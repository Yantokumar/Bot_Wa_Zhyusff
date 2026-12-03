import { downloadMediaMessage, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import {
  audioToSticker,
  extractAudioOpus,
  imageToSticker,
  videoToSticker,
} from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';
import {
  clearPendingSoundAudio,
  registerPendingSoundAudio,
} from '../../utils/soundSticker.js';

const FOCUS_ALIASES = {
  atas: 'top',
  top: 'top',
  bawah: 'bottom',
  bottom: 'bottom',
  kiri: 'left',
  left: 'left',
  kanan: 'right',
  right: 'right',
  tengah: 'center',
  center: 'center',
};

function parseStickerOptions(args = '') {
  const tokens = args.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let contain = false;
  let focus = 'center';
  let durationSeconds = null;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === 'full') {
      contain = true;
    } else if (FOCUS_ALIASES[t]) {
      focus = FOCUS_ALIASES[t];
    } else if ((t === 'durs' || t === 'dur' || t === 'durasi') && tokens[i + 1]) {
      const val = Number(tokens[i + 1]);
      if (Number.isFinite(val) && val > 0) {
        durationSeconds = Math.min(30, Math.max(1, Math.round(val)));
      }
      i++;
    }
  }

  return { contain, focus, durationSeconds };
}

export async function handleSticker({ sock, remoteJid, msg, logger, args }) {
  const target = getTargetMedia(msg);
  if (
    !target ||
    (!target.content.imageMessage && !target.content.videoMessage && !target.content.audioMessage)
  ) {
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          'Kirim foto/video dengan caption *.s*, atau balas (reply) foto/video/audio dengan *.s*',
          'Opsi fokus crop: *.s atas*, *.s bawah*, *.s kiri*, *.s kanan*, *.s full* (tanpa crop).',
          'Opsi durasi video: *.s durs 30* (maks. 30 detik, bisa digabung misal *.s atas durs 15*).',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  const stickerOpts = parseStickerOptions(args);
  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const { content, rawMessage } = target;

    if (content.imageMessage) {
      const buffer = await downloadMediaMessage(rawMessage, 'buffer', {}, { logger });
      const stickerBuffer = await imageToSticker(buffer, stickerOpts);
      await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
      await reactMessage(sock, remoteJid, msg, '✅');
      return;
    }

    if (content.videoMessage) {
      const buffer = await downloadMediaMessage(rawMessage, 'buffer', {}, { logger });
      const [stickerBuffer, audioBuffer] = await Promise.all([
        videoToSticker(buffer, stickerOpts),
        extractAudioOpus(buffer, { durationSeconds: stickerOpts.durationSeconds || 8 }),
      ]);

      if (!audioBuffer) {
        await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
        await reactMessage(sock, remoteJid, msg, '✅');
        return;
      }

      const media = await prepareWAMessageMedia(
        { audio: audioBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: false },
        { upload: sock.waUploadToServer }
      );
      const shaKey = registerPendingSoundAudio(stickerBuffer, media.audioMessage);
      try {
        await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
      } finally {
        clearPendingSoundAudio(shaKey);
      }
      await reactMessage(sock, remoteJid, msg, '✅');
      return;
    }

    if (content.audioMessage) {
      const stickerBuffer = await audioToSticker({
        durationSeconds: content.audioMessage.seconds || 0,
        isVoiceNote: Boolean(content.audioMessage.ptt),
      });
      await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
      await reactMessage(sock, remoteJid, msg, '✅');
    }
  } catch (err) {
    console.error('Gagal membuat stiker:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Maaf, gagal memproses media menjadi stiker. Pastikan ukuran/durasi video tidak terlalu besar.' },
      { quoted: msg }
    );
  }
}
