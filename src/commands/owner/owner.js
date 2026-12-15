import { execFile, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { downloadMediaMessage } from '@whiskeysockets/baileys';

const execFileAsync = promisify(execFile);
import { BOT_NAME, isOwner, OWNER_NUMBER } from '../../config.js';
import {
  createServerBackup,
  listServerBackups,
  readSessionEvents,
  restoreServerBackup,
} from '../../utils/backupSystem.js';
import { sendMenuWithBanner } from '../../utils/message.js';
import {
  banUser,
  getAntiCall,
  getAutoRead,
  getBannedUsers,
  getBotMode,
  getChannelInfo,
  getMaintenance,
  getPrefix,
  getStickerWatermark,
  setAntiCall,
  setAutoRead,
  setBotMode,
  setChannelInfo,
  setMaintenance,
  setPrefix,
  setStickerWatermark,
  unbanUser,
} from '../../utils/botStore.js';
import { extractTargetUsers } from '../../utils/groupAuth.js';
import { formatUptime, getTargetMedia, reactMessage, unwrapMessage } from '../../utils/message.js';

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function handleOwnerCommand({ sock, remoteJid, msg, logger, cmd, args, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Perintah ini khusus pemilik bot (Owner).' },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.menuowner' || cmd === '.ownermenu') {
    const [mode, autoread, anticall, maintenance, prefix, banned] = await Promise.all([
      getBotMode(),
      getAutoRead(),
      getAntiCall(),
      getMaintenance(),
      getPrefix(),
      getBannedUsers(),
    ]);
    const ownerMenu = [
      '╔════════════════════════╗',
      `     👑 *MENU OWNER ${BOT_NAME.toUpperCase()}* 👑`,
      `    Mode: *${mode.toUpperCase()}* | Prefix: *${prefix}*`,
      `    Maintenance: *${maintenance.enabled ? 'ON' : 'OFF'}* | Ban: *${banned.length}*`,
      '╚════════════════════════╝',
      '',
      '┌ ◦ *KONTROL OWNER 👑 :*',
      '│ ◦ Mode Privat / Publik (.self / .public)',
      '│ ◦ Mode Maintenance (.modemaintenance <waktu|off>)',
      '│ ◦ Auto Read Pesan (.autoread on/off)',
      '│ ◦ Tolak Panggilan Masuk (.anticall on/off)',
      '│ ◦ Ubah Prefix Perintah (.setprefix <simbol>)',
      '│ ◦ Ubah Saluran Bot (.setsaluran <id|reply> | <nama>)',
      '│ ◦ Ubah Watermark Stiker (.setwm <pack>|<author>)',
      '│ ◦ Backup Data JSON ke DM (.backupdata)',
      '│ ◦ Backup Server & Sesi (.backupserver)',
      '│ ◦ Daftar & Restore Backup (.listbackup / .restorebackup)',
      '│ ◦ Log Sesi WhatsApp (.ceklog)',
      '│ ◦ Blokir / Buka Blokir User (.ban / .unban @user)',
      '│ ◦ Daftar User Diblokir (.banlist)',
      '│ ◦ Broadcast ke Semua Grup (.bc <pesan>)',
      '│ ◦ Daftar Grup & Keluar Grup (.listgrup / .leavegrup <no>)',
      '│ ◦ Masuk Grup via Link (.join <link_grup>)',
      '│ ◦ Ganti PP & Bio Bot (.setppbot / .setbio <teks>)',
      '│ ◦ Update & Restart Bot (.update [force])',
      '│ ◦ Restart Server Bot (.restart)',
      '│ ◦ Cek Server & RAM (.sysinfo / .cekserver)',
      '└ - - - - - - - - - - - - - - - - - - - - ◦',
    ].join('\n');
    await sendMenuWithBanner(sock, remoteJid, msg, ownerMenu);
    return;
  }

  if (cmd === '.update') {
    const force = args.trim().toLowerCase() === 'force';
    await reactMessage(sock, remoteJid, msg, '⏳');

    try {
      const { stdout: pullOut } = await execFileAsync('git', ['pull'], { timeout: 60_000 });
      const pullText = pullOut.trim();
      const alreadyLatest = /Already up to date|Sudah mutakhir/i.test(pullText);

      if (alreadyLatest && !force) {
        await reactMessage(sock, remoteJid, msg, '✅');
        await sock.sendMessage(remoteJid, { text: '✅ Bot sudah versi terbaru dari GitHub.' }, { quoted: msg });
        return;
      }

      const steps = ['✅ *git pull* selesai'];
      if (force || /package(?:-lock)?\.json/i.test(pullText)) {
        const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        await execFileAsync(npmBin, ['install', '--no-audit', '--no-fund'], { timeout: 180_000 });
        steps.push('✅ *npm install* selesai');
      }

      if (force || /requirements\.txt/i.test(pullText)) {
        if (process.platform === 'win32') {
          await execFileAsync('python', ['-m', 'pip', 'install', '-r', 'requirements.txt'], { timeout: 180_000 });
        } else {
          try {
            await execFileAsync('pip3', ['install', '--break-system-packages', '-r', 'requirements.txt'], { timeout: 180_000 });
          } catch {
            await execFileAsync('pip3', ['install', '-r', 'requirements.txt'], { timeout: 180_000 });
          }
        }
        steps.push('✅ *pip install requirements.txt* selesai');
      }

      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            '🚀 *UPDATE BERHASIL*',
            ...steps,
            '',
            '♻️ Merestart bot (pastikan berjalan lewat PM2)...',
          ].join('\n'),
        },
        { quoted: msg }
      );

      setTimeout(() => {
        try { sock?.ws?.close?.(); } catch {}
        setTimeout(() => process.exit(0), 500);
      }, 1000);
    } catch (err) {
      console.error('Gagal update bot:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal update: ${err?.stderr || err?.message || 'Error tidak diketahui'}` },
        { quoted: msg }
      );
    }
    return;
  }

  if (cmd === '.restart' || cmd === '.reboot') {
    const underPm2 = Boolean(process.env.pm_id || process.env.PM2_HOME);
    await reactMessage(sock, remoteJid, msg, '♻️');
    await createServerBackup({ reason: 'pre-restart' }).catch(() => { });
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '♻️ *MERESTART SERVER BOT...*',
          underPm2
            ? '_Bot berjalan via PM2 dan akan otomatis menyala kembali dalam beberapa detik._'
            : '_Memulai ulang proses server bot secara langsung..._',
        ].join('\n'),
      },
      { quoted: msg }
    );

    setTimeout(() => {
      try {
        sock?.ws?.close?.();
      } catch {
        // Abaikan jika socket sudah tertutup
      }
      if (!underPm2) {
        const entryArgs = process.argv.slice(1);
        const child = spawn(process.execPath, entryArgs, {
          cwd: process.cwd(),
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
      }
      process.exit(0);
    }, 1000);
    return;
  }

  if (cmd === '.self' || cmd === '.public') {
    const mode = cmd === '.self' ? 'self' : 'public';
    await setBotMode(mode);
    const desc = mode === 'self'
      ? 'Bot sekarang dalam mode *SELF* (hanya merespons perintah dari Owner).'
      : 'Bot sekarang dalam mode *PUBLIC* (semua pengguna dapat memakai bot).';
    await sock.sendMessage(remoteJid, { text: desc }, { quoted: msg });
    return;
  }

  if (cmd === '.modemaintenance') {
    if (!args) {
      const current = await getMaintenance();
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `Status Maintenance: *${current.enabled ? `ON (${current.eta || 'segera'})` : 'OFF'}*`,
            'Aktifkan: *.modemaintenance 30 menit*',
            'Matikan: *.modemaintenance off*',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    if (args.trim().toLowerCase() === 'off') {
      await setMaintenance(false, '');
      await sock.sendMessage(
        remoteJid,
        { text: '✅ Mode *Maintenance* dimatikan. Bot kembali normal untuk semua pengguna.' },
        { quoted: msg }
      );
      return;
    }

    const eta = args.trim();
    await setMaintenance(true, eta);
    await sock.sendMessage(
      remoteJid,
      {
        text: `🛠️ Mode *Maintenance* diaktifkan!\nPerkiraan selesai: *${eta}*.\n_Ketik *.modemaintenance off* jika sudah selesai._`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.autoread') {
    const mode = args.toLowerCase();
    if (mode !== 'on' && mode !== 'off') {
      await sock.sendMessage(remoteJid, { text: 'Gunakan: *.autoread on* atau *.autoread off*' }, { quoted: msg });
      return;
    }
    await setAutoRead(mode === 'on');
    await sock.sendMessage(
      remoteJid,
      { text: `Fitur *autoread* berhasil diatur ke *${mode.toUpperCase()}*.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.anticall') {
    const mode = args.toLowerCase();
    if (mode !== 'on' && mode !== 'off') {
      await sock.sendMessage(remoteJid, { text: 'Gunakan: *.anticall on* atau *.anticall off*' }, { quoted: msg });
      return;
    }
    await setAntiCall(mode === 'on');
    await sock.sendMessage(
      remoteJid,
      { text: `Fitur *anticall* berhasil diatur ke *${mode.toUpperCase()}*.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.setprefix') {
    const nextPrefix = args.trim().split(/\s+/)[0] || '';
    if (!nextPrefix || nextPrefix.length > 3) {
      const current = await getPrefix();
      await sock.sendMessage(
        remoteJid,
        { text: `Prefix saat ini: *${current}*\nContoh ubah: *.setprefix !* atau *.setprefix .* (maks. 3 karakter).` },
        { quoted: msg }
      );
      return;
    }
    const saved = await setPrefix(nextPrefix === 'reset' ? '.' : nextPrefix);
    await sock.sendMessage(
      remoteJid,
      { text: `✅ Prefix perintah berhasil diubah menjadi *${saved}* (contoh: *${saved}menu*).` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.setwm') {
    if (!args) {
      const current = await getStickerWatermark();
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `Watermark stiker saat ini:`,
            `• *Pack:* ${current.packname}`,
            `• *Author:* ${current.author}`,
            '',
            'Contoh ubah: *.setwm NamaPack | NamaAuthor*',
            'Reset ke default: *.setwm reset*',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    if (args.trim().toLowerCase() === 'reset') {
      const reset = await setStickerWatermark('', '');
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Watermark stiker direset ke default (*${reset.packname}* | *${reset.author}*).` },
        { quoted: msg }
      );
      return;
    }

    const [packRaw, authorRaw] = args.split('|');
    const packname = packRaw?.trim() || '';
    const author = authorRaw?.trim() || '';
    if (!packname) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Format: *.setwm NamaPack | NamaAuthor* atau *.setwm reset*' },
        { quoted: msg }
      );
      return;
    }

    const updated = await setStickerWatermark(packname, author);
    await sock.sendMessage(
      remoteJid,
      { text: `✅ Watermark default stiker diubah menjadi:\n• *Pack:* ${updated.packname}\n• *Author:* ${updated.author}` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.setsaluran') {
    const quoted = unwrapMessage(msg.message)?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedNewsletter = unwrapMessage(quoted)?.extendedTextMessage?.contextInfo?.forwardedNewsletterMessageInfo
      || unwrapMessage(quoted)?.imageMessage?.contextInfo?.forwardedNewsletterMessageInfo
      || unwrapMessage(quoted)?.videoMessage?.contextInfo?.forwardedNewsletterMessageInfo;

    if (!args && !quotedNewsletter?.newsletterJid) {
      const current = await getChannelInfo();
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            '📢 *PENGATURAN SALURAN BOT*',
            `• *ID Saluran:* ${current.jid || '_Belum diatur_'}`,
            `• *Nama Tampilan:* ${current.name}`,
            '',
            'Cara mengatur:',
            '1️⃣ Teruskan (forward) pesan dari saluran Anda ke bot, lalu balas (reply) pesan itu dengan *.setsaluran*',
            '2️⃣ Atau ketik: *.setsaluran 120363xxxxxx@newsletter | Ikuti Saluran Info Bot*',
            '3️⃣ Reset/hapus: *.setsaluran reset*',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    if (args.trim().toLowerCase() === 'reset') {
      await setChannelInfo('', '');
      await sock.sendMessage(remoteJid, { text: '✅ ID Saluran bot direset.' }, { quoted: msg });
      return;
    }

    if (quotedNewsletter?.newsletterJid && !args.includes('@newsletter')) {
      const name = args.trim() || quotedNewsletter.newsletterName || 'Ikuti Saluran Info Bot';
      const updated = await setChannelInfo(quotedNewsletter.newsletterJid, name);
      await sock.sendMessage(
        remoteJid,
        {
          text: `✅ Saluran bot berhasil terhubung!\n• *ID:* ${updated.jid}\n• *Nama:* ${updated.name}`,
        },
        { quoted: msg }
      );
      return;
    }

    const [jidRaw, nameRaw] = args.split('|');
    const jidInput = jidRaw?.trim() || '';
    const channelMatch = jidInput.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/i);

    if (channelMatch) {
      try {
        const meta = await sock.newsletterMetadata('invite', channelMatch[1]);
        if (!meta?.id) {
          await sock.sendMessage(remoteJid, { text: 'Gagal mengambil ID saluran dari link tersebut.' }, { quoted: msg });
          return;
        }
        const name = nameRaw?.trim() || meta.name || 'Ikuti Saluran Info Bot';
        const updated = await setChannelInfo(meta.id, name);
        await sock.sendMessage(
          remoteJid,
          { text: `✅ Saluran bot terhubung!\n• *ID:* ${updated.jid}\n• *Nama:* ${updated.name}` },
          { quoted: msg }
        );
      } catch (err) {
        console.error('Gagal resolve link saluran:', err);
        await sock.sendMessage(remoteJid, { text: 'Gagal membaca link saluran tersebut.' }, { quoted: msg });
      }
      return;
    }

    const jid = jidInput;
    if (!jid.endsWith('@newsletter')) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan link saluran (*https://whatsapp.com/channel/...*), ID *@newsletter*, atau reply pesan dari saluran dengan *.setsaluran*' },
        { quoted: msg }
      );
      return;
    }
    const name = nameRaw?.trim() || 'Ikuti Saluran Info Bot';
    const updated = await setChannelInfo(jid, name);
    await sock.sendMessage(
      remoteJid,
      { text: `✅ Saluran bot disimpan!\n• *ID:* ${updated.jid}\n• *Nama:* ${updated.name}` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.backupdata') {
    await reactMessage(sock, remoteJid, msg, '⏳');
    const dataDir = path.resolve('data');
    try {
      const entries = await fs.readdir(dataDir);
      const jsonFiles = entries.filter((f) => f.endsWith('.json'));
      if (jsonFiles.length === 0) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: 'Belum ada file data JSON di folder data/.' }, { quoted: msg });
        return;
      }

      const ownerJid = `${OWNER_NUMBER}@s.whatsapp.net`;
      for (const fileName of jsonFiles) {
        const buf = await fs.readFile(path.join(dataDir, fileName));
        await sock.sendMessage(ownerJid, {
          document: buf,
          fileName,
          mimetype: 'application/json',
        });
      }

      await reactMessage(sock, remoteJid, msg, '✅');
      if (remoteJid !== ownerJid) {
        await sock.sendMessage(
          remoteJid,
          { text: `✅ ${jsonFiles.length} file backup JSON sudah dikirim ke DM Owner.` },
          { quoted: msg }
        );
      }
    } catch (err) {
      console.error('Gagal mengirim backup data:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal membuat backup data JSON.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.backupserver' || cmd === '.backupnow') {
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const meta = await createServerBackup({ reason: 'manual' });
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            '💾 *BACKUP SERVER BERHASIL*',
            `• Snapshot: \`${meta.name}\``,
            `• Sesi auth_info: ${meta.hasAuth ? '✅ Tersimpan' : '⚠️ Tidak valid/kosong'}`,
            `• File data JSON: *${meta.dataFiles} file*`,
            '_Maksimal 5 snapshot terbaru disimpan otomatis di folder backups/._',
          ].join('\n'),
        },
        { quoted: msg }
      );
    } catch (err) {
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: `❌ Gagal membuat backup server: ${err?.message || err}` }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.listbackup') {
    const backups = await listServerBackups();
    if (backups.length === 0) {
      await sock.sendMessage(remoteJid, { text: '📭 Belum ada snapshot backup di server. Ketik *.backupserver* untuk membuat.' }, { quoted: msg });
      return;
    }
    const lines = backups.map((b, idx) => (
      `${idx + 1}. \`${b.name}\`\n   Auth: ${b.hasAuth ? '✅' : '❌'} | Data: ${b.dataFiles} file | Alasan: ${b.reason}`
    ));
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '🗂️ *DAFTAR BACKUP SERVER*',
          '',
          ...lines,
          '',
          '_Pulihkan dengan: *.restorebackup [nama_snapshot]*_',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.restorebackup') {
    const targetName = args.trim().split(/\s+/)[0] || '';
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const res = await restoreServerBackup({ name: targetName, scope: 'all' });
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            '♻️ *RESTORE BACKUP BERHASIL*',
            `• Snapshot: \`${res.name}\``,
            `• Sesi auth_info: ${res.restoredAuth ? '✅ Dipulihkan' : '⏭️ Dilewati'}`,
            `• Data JSON: *${res.restoredData} file dipulihkan*`,
            '',
            '_Merestart bot untuk memuat sesi & data yang dipulihkan..._',
          ].join('\n'),
        },
        { quoted: msg }
      );
      setTimeout(() => {
        try { sock?.ws?.close?.(); } catch {}
        setTimeout(() => process.exit(0), 500);
      }, 1000);
    } catch (err) {
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: `❌ Gagal restore backup: ${err?.message || err}` }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.ceklog' || cmd === '.sessionlog') {
    const events = await readSessionEvents(15);
    if (events.length === 0) {
      await sock.sendMessage(remoteJid, { text: '📭 Belum ada catatan event sesi di *data/session_events.log*.' }, { quoted: msg });
      return;
    }
    await sock.sendMessage(
      remoteJid,
      { text: `📋 *LOG SESI WHATSAPP (15 TERAKHIR)*\n\n${events.join('\n')}` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.sysinfo' || cmd === '.cekserver') {
    const mem = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const cpus = os.cpus();
    let groupCount = 0;
    try {
      const groups = await sock.groupFetchAllParticipating();
      groupCount = Object.keys(groups || {}).length;
    } catch {
      // Abaikan jika gagal mengambil daftar grup
    }
    const [mode, autoread] = await Promise.all([getBotMode(), getAutoRead()]);

    const info = [
      `🖥️ *STATUS SERVER ${BOT_NAME.toUpperCase()}*`,
      `• *Mode Bot:* ${mode.toUpperCase()} | *AutoRead:* ${autoread ? 'ON' : 'OFF'}`,
      `• *Grup Aktif:* ${groupCount} grup`,
      `• *Uptime Bot:* ${formatUptime(process.uptime())}`,
      `• *Uptime OS:* ${formatUptime(os.uptime())}`,
      `• *Node.js:* ${process.version} (${os.platform()} ${os.arch()})`,
      `• *CPU:* ${cpus[0]?.model || '-'} (${cpus.length} core)`,
      `• *RAM Bot (RSS):* ${formatMb(mem.rss)} (Heap: ${formatMb(mem.heapUsed)})`,
      `• *RAM Sistem:* ${formatMb(totalMem - freeMem)} / ${formatMb(totalMem)} terpakai`,
    ].join('\n');

    await sock.sendMessage(remoteJid, { text: info }, { quoted: msg });
    return;
  }

  if (cmd === '.listgrup') {
    try {
      const groupsMap = await sock.groupFetchAllParticipating();
      const groups = Object.values(groupsMap || {}).sort((a, b) =>
        (a.subject || '').localeCompare(b.subject || '')
      );
      if (groups.length === 0) {
        await sock.sendMessage(remoteJid, { text: 'Bot belum tergabung di grup mana pun.' }, { quoted: msg });
        return;
      }
      const lines = groups.map(
        (g, idx) => `${idx + 1}. *${g.subject || 'Tanpa Nama'}* (${g.participants?.length || 0} anggota)\n   ID: \`${g.id}\``
      );
      await sock.sendMessage(
        remoteJid,
        {
          text: `*Daftar Grup Aktif (${groups.length}):*\n\n${lines.join('\n')}\n\n_Ketik *.leavegrup <nomor>* untuk mengeluarkan bot._`,
        },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal mengambil daftar grup:', err);
      await sock.sendMessage(remoteJid, { text: 'Gagal mengambil daftar grup.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.leavegrup') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan nomor urut dari *.listgrup* atau ID grup.\nContoh: *.leavegrup 1*' },
        { quoted: msg }
      );
      return;
    }

    try {
      let targetJid = args.trim();
      let groupName = targetJid;

      if (/^\d+$/.test(targetJid)) {
        const groupsMap = await sock.groupFetchAllParticipating();
        const groups = Object.values(groupsMap || {}).sort((a, b) =>
          (a.subject || '').localeCompare(b.subject || '')
        );
        const targetGroup = groups[Number(targetJid) - 1];
        if (!targetGroup) {
          await sock.sendMessage(remoteJid, { text: 'Nomor grup tidak ditemukan di *.listgrup*.' }, { quoted: msg });
          return;
        }
        targetJid = targetGroup.id;
        groupName = targetGroup.subject || targetJid;
      }

      await sock.groupLeave(targetJid);
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Bot berhasil keluar dari grup *${groupName}*.` },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal keluar dari grup:', err);
      await sock.sendMessage(remoteJid, { text: 'Gagal mengeluarkan bot dari grup tersebut.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.join') {
    const match = args.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/i);
    if (!match) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan link undangan grup WhatsApp yang valid.\nContoh: *.join https://chat.whatsapp.com/xxxx*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const groupId = await sock.groupAcceptInvite(match[1]);
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Bot berhasil bergabung ke grup${groupId ? ` (${groupId})` : ''}.` },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal bergabung ke grup:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(
        remoteJid,
        { text: 'Gagal bergabung ke grup. Pastikan link aktif dan tidak memerlukan persetujuan admin.' },
        { quoted: msg }
      );
    }
    return;
  }

  if (cmd === '.setppbot') {
    const target = getTargetMedia(msg);
    if (!target?.content?.imageMessage) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Kirim foto dengan caption *.setppbot* atau balas (reply) foto dengan *.setppbot*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const botBase = sock.user?.id?.split(':')[0]?.split('@')[0];
      const botJid = botBase ? `${botBase}@s.whatsapp.net` : sock.user?.id;
      await sock.updateProfilePicture(botJid, buffer);
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(remoteJid, { text: '✅ Foto profil bot berhasil diperbarui.' }, { quoted: msg });
    } catch (err) {
      console.error('Gagal mengubah PP bot:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengubah foto profil bot.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.setbio') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan teks bio baru.\nContoh: *.setbio Murchaa Aktif 24 Jam*' },
        { quoted: msg }
      );
      return;
    }
    try {
      await sock.updateProfileStatus(args);
      await sock.sendMessage(remoteJid, { text: `✅ Bio bot berhasil diubah menjadi:\n_${args}_` }, { quoted: msg });
    } catch (err) {
      console.error('Gagal mengubah bio bot:', err);
      await sock.sendMessage(remoteJid, { text: 'Gagal mengubah bio bot.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.banlist') {
    const banned = await getBannedUsers();
    if (banned.length === 0) {
      await sock.sendMessage(remoteJid, { text: 'Daftar blokir (ban) masih kosong.' }, { quoted: msg });
      return;
    }
    const list = banned.map((num, i) => `${i + 1}. @${num}`).join('\n');
    await sock.sendMessage(
      remoteJid,
      {
        text: `*Daftar User Diblokir (${banned.length}):*\n${list}`,
        mentions: banned.map((num) => `${num}@s.whatsapp.net`),
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.ban' || cmd === '.unban') {
    const targets = extractTargetUsers(msg, args);
    if (targets.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `Tag (@user), balas pesan, atau masukkan nomor.\nContoh: *${cmd} 6281234567890*` },
        { quoted: msg }
      );
      return;
    }

    if (cmd === '.ban') {
      const results = [];
      const mentions = [];
      for (const jid of targets) {
        const num = jid.split('@')[0];
        if (num === OWNER_NUMBER) {
          results.push(`• @${num} tidak bisa diblokir (Owner).`);
          mentions.push(jid);
          continue;
        }
        const { added, number } = await banUser(jid);
        if (number) {
          mentions.push(`${number}@s.whatsapp.net`);
          results.push(
            added
              ? `• @${number} berhasil diblokir dari bot.`
              : `• @${number} sudah ada di daftar blokir.`
          );
        }
      }
      await sock.sendMessage(
        remoteJid,
        { text: results.join('\n'), mentions },
        { quoted: msg }
      );
      return;
    }

    const results = [];
    const mentions = [];
    for (const jid of targets) {
      const { removed, number } = await unbanUser(jid);
      if (number) {
        mentions.push(`${number}@s.whatsapp.net`);
        results.push(
          removed
            ? `• @${number} berhasil dibuka blokirnya.`
            : `• @${number} tidak ada di daftar blokir.`
        );
      }
    }
    await sock.sendMessage(
      remoteJid,
      { text: results.join('\n'), mentions },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.bc') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan pesan pengumuman.\nContoh: *.bc Bot akan maintenance pukul 22.00*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');

    try {
      const groupsMap = await sock.groupFetchAllParticipating();
      const groupJids = Object.keys(groupsMap || {});
      if (groupJids.length === 0) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: 'Tidak ada grup aktif yang ditemukan.' }, { quoted: msg });
        return;
      }

      const broadcastText = `*📢 PENGUMUMAN BOT*\n\n${args}`;
      let sentCount = 0;

      for (const jid of groupJids) {
        try {
          await sock.sendMessage(jid, { text: broadcastText });
          sentCount++;
        } catch (err) {
          console.error(`Gagal broadcast ke ${jid}:`, err);
        }
        await new Promise((r) => setTimeout(r, 400));
      }

      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        { text: `Broadcast selesai dikirim ke *${sentCount}/${groupJids.length}* grup aktif.` },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal menjalankan broadcast:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengirim broadcast.' }, { quoted: msg });
    }
  }
}
