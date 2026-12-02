import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { videoToMp3 } from '../../services/media.js';
import { getTargetMedia } from '../../utils/message.js';

export async function handleToMp3({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target?.content?.videoMessage) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim video dengan caption *.tomp3*, atau balas video dengan *.tomp3*' },
      { quoted: msg }
    );
    return;
  }

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const mp3Buffer = await videoToMp3(buffer);
    await sock.sendMessage(
      remoteJid,
      { audio: mp3Buffer, mimetype: 'audio/mpeg' },
      { quoted: msg }
    );
  } catch (err) {
    console.error('Gagal mengekstrak MP3:', err);
    await sock.sendMessage(
      remoteJid,
      { text: 'Gagal mengekstrak audio MP3 dari video tersebut.' },
      { quoted: msg }
    );
  }
}
