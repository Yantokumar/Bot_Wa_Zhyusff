import { isOwner, OWNER_NUMBER } from '../../config.js';
import {
  banUser,
  getBannedUsers,
  setBotMode,
  unbanUser,
} from '../../utils/botStore.js';
import { extractTargetUsers } from '../../utils/groupAuth.js';
import { reactMessage } from '../../utils/message.js';

export async function handleOwnerCommand({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Perintah ini khusus pemilik bot (Owner).' },
      { quoted: msg }
    );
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
