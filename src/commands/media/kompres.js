import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { compressImage, compressVideo } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function handleKompres({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target || (!target.content.imageMessage && !target.content.videoMessage)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim atau balas (reply) foto/video dengan *.kompres*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const beforeSize = formatBytes(buffer.length);

    if (target.content.imageMessage) {
      const compressed = await compressImage(buffer);
      await sock.sendMessage(
        remoteJid,
        {
          image: compressed,
          caption: `📦 Kompresi selesai: *${beforeSize}* → *${formatBytes(compressed.length)}*`,
        },
        { quoted: msg }
      );
    } else {
      const compressed = await compressVideo(buffer);
      await sock.sendMessage(
        remoteJid,
        {
          video: compressed,
          caption: `📦 Kompresi selesai: *${beforeSize}* → *${formatBytes(compressed.length)}*`,
        },
        { quoted: msg }
      );
    }

    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal mengompres media:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(remoteJid, { text: 'Gagal mengompres foto/video tersebut.' }, { quoted: msg });
  }
}
