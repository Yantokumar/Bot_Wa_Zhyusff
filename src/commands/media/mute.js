import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { muteVideo } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleMute({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target?.content?.videoMessage) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim video dengan caption *.mute*, atau balas (reply) video dengan *.mute*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const mutedBuffer = await muteVideo(buffer);
    await sock.sendMessage(
      remoteJid,
      { video: mutedBuffer, caption: '🔇 Audio video berhasil dihapus.' },
      { quoted: msg }
    );
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal menghapus suara video:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(remoteJid, { text: 'Gagal menghapus suara dari video.' }, { quoted: msg });
  }
}
