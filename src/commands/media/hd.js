import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { enhanceImageHD } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleHd({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target || (!target.content.imageMessage && !target.content.stickerMessage)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim foto dengan caption *.hd*, atau balas (reply) foto/stiker dengan *.hd*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const hdBuffer = await enhanceImageHD(buffer);
    await sock.sendMessage(
      remoteJid,
      { image: hdBuffer, caption: '✨ Gambar berhasil dipertajam.' },
      { quoted: msg }
    );
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal mempertajam gambar:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(remoteJid, { text: 'Gagal memproses gambar ke HD.' }, { quoted: msg });
  }
}
