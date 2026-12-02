import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { stickerToVideo } from '../../services/media.js';
import { getTargetMedia } from '../../utils/message.js';

export async function handleToVideo({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target?.content?.stickerMessage) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Balas (reply) stiker animasi dengan perintah *.tovideo*' },
      { quoted: msg }
    );
    return;
  }

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const mp4Buffer = await stickerToVideo(buffer);
    await sock.sendMessage(remoteJid, { video: mp4Buffer }, { quoted: msg });
  } catch (err) {
    console.error('Gagal mengubah stiker ke video:', err);
    await sock.sendMessage(
      remoteJid,
      { text: err.message || 'Gagal mengubah stiker menjadi video.' },
      { quoted: msg }
    );
  }
}
