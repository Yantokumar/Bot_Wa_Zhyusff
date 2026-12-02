import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { stickerToImage } from '../../services/media.js';
import { getTargetMedia } from '../../utils/message.js';

export async function handleToImg({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target?.content?.stickerMessage) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Balas (reply) sebuah stiker dengan perintah *.toimg*' },
      { quoted: msg }
    );
    return;
  }

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const pngBuffer = await stickerToImage(buffer);
    await sock.sendMessage(remoteJid, { image: pngBuffer }, { quoted: msg });
  } catch (err) {
    console.error('Gagal mengubah stiker ke gambar:', err);
    await sock.sendMessage(remoteJid, { text: 'Gagal mengubah stiker menjadi gambar.' }, { quoted: msg });
  }
}
