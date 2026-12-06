import { BOT_NAME, normalizePhoneNumber, OWNER_NUMBER } from '../../config.js';
import { isGroupJid } from '../../utils/groupAuth.js';
import { reactMessage } from '../../utils/message.js';

export async function handleOwnerAndReport({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (!OWNER_NUMBER) {
    await sock.sendMessage(
      remoteJid,
      { text: '⚠️ *KONFIGURASI BELUM LENGKAP*\nNomor Owner belum diatur di `.env` (`OWNER_NUMBER`).' },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.owner') {
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:Owner ${BOT_NAME}`,
      `ORG:${BOT_NAME};`,
      `TEL;type=CELL;type=VOICE;waid=${OWNER_NUMBER}:+${OWNER_NUMBER}`,
      'END:VCARD',
    ].join('\n');

    await sock.sendMessage(
      remoteJid,
      {
        contacts: {
          displayName: `Owner ${BOT_NAME}`,
          contacts: [{ vcard }],
        },
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.report') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan laporan atau masukan.\nContoh: *.report Fitur .tt error pada link ini*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');

    const reporterNum = normalizePhoneNumber(
      msg?.key?.participantAlt || msg?.key?.remoteJidAlt || senderJid
    );
    const reporterJid = reporterNum ? `${reporterNum}@s.whatsapp.net` : senderJid;
    const origin = isGroupJid(remoteJid) ? `Grup (${remoteJid})` : 'Chat Pribadi (DM)';

    try {
      await sock.sendMessage(`${OWNER_NUMBER}@s.whatsapp.net`, {
        text: [
          `📩 *LAPORAN PENGGUNA ${BOT_NAME.toUpperCase()}*`,
          `• *Dari:* @${reporterNum || senderJid.split('@')[0]}`,
          `• *Sumber:* ${origin}`,
          '',
          `*Pesan:*\n${args}`,
        ].join('\n'),
        mentions: [reporterJid],
      });
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        { text: '📩 *LAPORAN TERKIRIM!*\nTerima kasih, laporanmu sudah diteruskan ke Owner untuk ditindaklanjuti.' },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal mengirim report ke owner:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(
        remoteJid,
        { text: '❌ *LAPORAN GAGAL TERKIRIM*\nTerjadi kendala saat meneruskan pesan ke Owner. Silakan coba lagi nanti.' },
        { quoted: msg }
      );
    }
  }
}
