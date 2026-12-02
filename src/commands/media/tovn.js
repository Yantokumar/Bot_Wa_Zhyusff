import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { mediaToVoiceNote } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

function parseBoostDb(args) {
  const num = Number(String(args || '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(num) || num <= 0) return 10;
  return Math.min(25, Math.max(1, Math.round(num)));
}

export async function handleToVnAndVolume({ sock, remoteJid, msg, logger, cmd, args }) {
  const target = getTargetMedia(msg);
  if (!target || (!target.content.audioMessage && !target.content.videoMessage)) {
    const usage = cmd === '.naikanvolume'
      ? 'Balas (reply) Voice Note, audio, atau video dengan *.naikanvolume [dB]* (default: 10dB).'
      : 'Balas (reply) file audio/MP3 atau video dengan *.tovn* untuk mengubahnya menjadi Voice Note.';
    await sock.sendMessage(remoteJid, { text: usage }, { quoted: msg });
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const isVolumeBoost = cmd === '.naikanvolume';
    const boostDb = isVolumeBoost ? parseBoostDb(args) : 0;

    const oggBuffer = await mediaToVoiceNote(buffer, { boostDb });
    const ptt = isVolumeBoost
      ? Boolean(target.content.audioMessage ? target.content.audioMessage.ptt : true)
      : true;

    await sock.sendMessage(
      remoteJid,
      { audio: oggBuffer, mimetype: 'audio/ogg; codecs=opus', ptt },
      { quoted: msg }
    );
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error(`Gagal memproses ${cmd}:`, err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: `Gagal memproses media untuk *${cmd}*.` },
      { quoted: msg }
    );
  }
}
