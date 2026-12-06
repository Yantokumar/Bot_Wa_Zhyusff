import { getGroupStatus, isGroupJid } from '../../utils/groupAuth.js';
import {
  addBadWord,
  getGroupSettings,
  removeBadWord,
  setGroupSetting,
} from '../../utils/groupStore.js';
import { unwrapMessage } from '../../utils/message.js';

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

async function requireGroupAdmin(sock, remoteJid, senderJid, msg) {
  if (!isGroupJid(remoteJid)) {
    await sock.sendMessage(
      remoteJid,
      { text: '👥 *KHUSUS GRUP*\nPerintah ini hanya bisa digunakan di dalam chat grup.' },
      { quoted: msg }
    );
    return null;
  }
  const status = await getGroupStatus(sock, remoteJid, senderJid);
  if (!status.isSenderAdmin) {
    await sock.sendMessage(
      remoteJid,
      { text: '🛡️ *KHUSUS ADMIN GRUP*\nPerintah ini hanya dapat dijalankan oleh Admin grup.' },
      { quoted: msg }
    );
    return null;
  }
  return status;
}

function normalizeTime(raw) {
  const match = raw.trim().match(TIME_RE);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export async function handleGroupCommand({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (cmd === '.infogrup') {
    if (!isGroupJid(remoteJid)) {
      await sock.sendMessage(
      remoteJid,
      { text: '👥 *KHUSUS GRUP*\nPerintah ini hanya bisa digunakan di dalam chat grup.' },
      { quoted: msg }
    );
      return;
    }
    const [status, settings] = await Promise.all([
      getGroupStatus(sock, remoteJid, senderJid),
      getGroupSettings(remoteJid),
    ]);
    const adminCount = status.participants.filter(
      (p) => p.admin === 'admin' || p.admin === 'superadmin'
    ).length;
    const antilinkLabel = settings.antilink === 'warn'
      ? 'ON (AUTO WARN)'
      : settings.antilink ? 'ON' : 'OFF';
    const antitoxicLabel = settings.antitoxic
      ? `ON (${settings.badwords.length} kata)`
      : 'OFF';

    const infoText = [
      `📊 *INFO GRUP: ${status.meta.subject || 'Grup'}*`,
      `• *Anggota:* ${status.participants.length} orang (${adminCount} admin)`,
      `• *Status Chat:* ${status.meta.announce ? 'Tertutup (Khusus Admin)' : 'Terbuka'}`,
      `• *Bot Admin:* ${status.isBotAdmin ? 'Ya' : 'Tidak'}`,
      '',
      '⚙️ *Pengaturan Fitur Bot:*',
      `• *Welcome:* ${settings.welcome ? 'ON' : 'OFF'}`,
      `• *Goodbye:* ${settings.goodbye ? 'ON' : 'OFF'}`,
      `• *Anti-Link:* ${antilinkLabel}`,
      `• *Anti-Toxic:* ${antitoxicLabel}`,
      `• *Anti-Spam:* ${settings.antispam ? 'ON' : 'OFF'}`,
      `• *Buka Otomatis:* ${settings.autoOpen || 'OFF'}`,
      `• *Tutup Otomatis:* ${settings.autoClose || 'OFF'}`,
    ].join('\n');

    await sock.sendMessage(remoteJid, { text: infoText }, { quoted: msg });
    return;
  }

  const status = await requireGroupAdmin(sock, remoteJid, senderJid, msg);
  if (!status) return;

  const mentions = status.participants.map((p) => p.id);

  if (cmd === '.hidetag') {
    const text = args || 'Perhatian semuanya!';
    await sock.sendMessage(remoteJid, { text, mentions }, { quoted: msg });
    return;
  }

  if (cmd === '.tagall') {
    const header = args ? `${args}\n\n` : '*Tag Semua Anggota:*\n';
    const list = mentions.map((id) => `@${id.split('@')[0]}`).join(' ');
    await sock.sendMessage(remoteJid, { text: `${header}${list}`, mentions }, { quoted: msg });
    return;
  }

  if (cmd === '.welcome' || cmd === '.goodbye' || cmd === '.antitoxic' || cmd === '.antispam') {
    const mode = args.toLowerCase();
    if (mode !== 'on' && mode !== 'off') {
      await sock.sendMessage(remoteJid, { text: `Gunakan: *${cmd} on* atau *${cmd} off*` }, { quoted: msg });
      return;
    }
    const key = cmd.slice(1);
    if ((key === 'antitoxic' || key === 'antispam') && mode === 'on' && !status.isBotAdmin) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Jadikan bot sebagai admin grup dulu agar bisa menghapus pesan dan memberi warn.' },
        { quoted: msg }
      );
      return;
    }
    await setGroupSetting(remoteJid, key, mode === 'on');
    await sock.sendMessage(
      remoteJid,
      { text: `Fitur *${key}* berhasil diatur ke *${mode.toUpperCase()}*.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.setwelcome' || cmd === '.setgoodbye') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: `Masukkan teks kustom.\nContoh: *${cmd} Selamat datang @user di @group!*` },
        { quoted: msg }
      );
      return;
    }
    const key = cmd === '.setwelcome' ? 'welcomeText' : 'goodbyeText';
    await setGroupSetting(remoteJid, key, args);
    await sock.sendMessage(
      remoteJid,
      { text: `Teks *${cmd === '.setwelcome' ? 'welcome' : 'goodbye'}* berhasil disimpan.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.antilink') {
    const mode = args.toLowerCase();
    if (mode !== 'on' && mode !== 'off' && mode !== 'warn') {
      await sock.sendMessage(
        remoteJid,
        { text: 'Gunakan: *.antilink on*, *.antilink warn* (hapus + auto warn), atau *.antilink off*' },
        { quoted: msg }
      );
      return;
    }
    if (mode !== 'off' && !status.isBotAdmin) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Jadikan bot sebagai admin grup dulu agar bisa menghapus pesan link.' },
        { quoted: msg }
      );
      return;
    }
    const value = mode === 'off' ? false : mode === 'warn' ? 'warn' : true;
    await setGroupSetting(remoteJid, 'antilink', value);
    const label = mode === 'warn' ? 'ON (AUTO WARN)' : mode.toUpperCase();
    await sock.sendMessage(
      remoteJid,
      { text: `Fitur *antilink* berhasil diatur ke *${label}*.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.badword') {
    const [sub, ...rest] = args.split(/\s+/);
    const subCmd = (sub || '').toLowerCase();
    const word = rest.join(' ').trim();

    if (subCmd === 'list') {
      const settings = await getGroupSettings(remoteJid);
      const listText = settings.badwords.length
        ? settings.badwords.map((w, i) => `${i + 1}. ${w}`).join('\n')
        : '_Belum ada kata terlarang._';
      await sock.sendMessage(remoteJid, { text: `*Daftar Kata Terlarang:*\n${listText}` }, { quoted: msg });
      return;
    }

    if (subCmd === 'add' && word) {
      const { added } = await addBadWord(remoteJid, word);
      await sock.sendMessage(
        remoteJid,
        { text: added ? `Kata *${word.toLowerCase()}* ditambahkan ke filter.` : `Kata *${word.toLowerCase()}* sudah ada di filter.` },
        { quoted: msg }
      );
      return;
    }

    if ((subCmd === 'del' || subCmd === 'remove') && word) {
      const { removed } = await removeBadWord(remoteJid, word);
      await sock.sendMessage(
        remoteJid,
        { text: removed ? `Kata *${word.toLowerCase()}* dihapus dari filter.` : `Kata *${word.toLowerCase()}* tidak ditemukan di filter.` },
        { quoted: msg }
      );
      return;
    }

    await sock.sendMessage(
      remoteJid,
      { text: 'Gunakan:\n*.badword add <kata>*\n*.badword del <kata>*\n*.badword list*' },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.bukaauto' || cmd === '.tutupauto') {
    if (!status.isBotAdmin) {
      await sock.sendMessage(remoteJid, { text: 'Bot harus menjadi admin grup untuk jadwal buka/tutup otomatis.' }, { quoted: msg });
      return;
    }
    const isOpenCmd = cmd === '.bukaauto';
    const key = isOpenCmd ? 'autoOpen' : 'autoClose';
    const label = isOpenCmd ? 'buka grup otomatis' : 'tutup grup otomatis';

    if (args.toLowerCase() === 'off') {
      await setGroupSetting(remoteJid, key, '');
      await sock.sendMessage(remoteJid, { text: `Jadwal *${label}* dimatikan.` }, { quoted: msg });
      return;
    }

    const hhmm = normalizeTime(args);
    if (!hhmm) {
      await sock.sendMessage(
        remoteJid,
        { text: `Format jam tidak valid. Contoh: *${cmd} ${isOpenCmd ? '06:00' : '22:00'}* atau *${cmd} off*` },
        { quoted: msg }
      );
      return;
    }

    await setGroupSetting(remoteJid, key, hhmm);
    await sock.sendMessage(
      remoteJid,
      { text: `Jadwal *${label}* diatur ke pukul *${hhmm}* setiap hari.` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.del') {
    const ctx = unwrapMessage(msg.message)?.extendedTextMessage?.contextInfo;
    if (!ctx?.stanzaId) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Balas (reply) pesan yang dikirim oleh bot dengan *.del*' },
        { quoted: msg }
      );
      return;
    }

    const targetCandidates = [ctx.participant, ctx.participantAlt]
      .filter(Boolean)
      .map((j) => j.split(':')[0].split('@')[0]);
    const isBotMsg = targetCandidates.some((base) => status.botIds.includes(base));

    if (!isBotMsg) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Perintah *.del* hanya bisa menghapus pesan yang dikirim oleh bot.' },
        { quoted: msg }
      );
      return;
    }

    await sock.sendMessage(remoteJid, {
      delete: {
        remoteJid,
        fromMe: true,
        id: ctx.stanzaId,
        participant: ctx.participant,
      },
    });
    return;
  }

  if (cmd === '.linkgrup' || cmd === '.resetlink') {
    if (!status.isBotAdmin) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Bot harus menjadi admin grup untuk mengakses atau mereset link undangan grup.' },
        { quoted: msg }
      );
      return;
    }
    try {
      const code = cmd === '.resetlink'
        ? await sock.groupRevokeInvite(remoteJid)
        : await sock.groupInviteCode(remoteJid);
      const label = cmd === '.resetlink' ? '🔄 *Link Undangan Grup Direset:*' : '🔗 *Link Undangan Grup:*';
      await sock.sendMessage(
        remoteJid,
        { text: `${label}\nhttps://chat.whatsapp.com/${code}` },
        { quoted: msg }
      );
    } catch (err) {
      console.error(`Gagal menjalankan ${cmd}:`, err);
      await sock.sendMessage(remoteJid, { text: `Gagal menjalankan perintah *${cmd}*.` }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.grup') {
    if (!status.isBotAdmin) {
      await sock.sendMessage(remoteJid, { text: 'Bot harus menjadi admin grup untuk membuka/menutup grup.' }, { quoted: msg });
      return;
    }
    const mode = args.toLowerCase();
    if (mode !== 'buka' && mode !== 'tutup') {
      await sock.sendMessage(remoteJid, { text: 'Gunakan: *.grup buka* atau *.grup tutup*' }, { quoted: msg });
      return;
    }
    await sock.groupSettingUpdate(remoteJid, mode === 'buka' ? 'not_announcement' : 'announcement');
    await sock.sendMessage(
      remoteJid,
      { text: `Grup berhasil *${mode === 'buka' ? 'dibuka (semua anggota bisa chat)' : 'ditutup (khusus admin)'}*.` },
      { quoted: msg }
    );
  }
}
