import { downloadMediaMessage, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import {
  addStickerExif,
  audioBufferToOpus,
  imageToSticker,
} from '../../services/media.js';
import { reactMessage, unwrapMessage } from '../../utils/message.js';
import {
  clearPendingSoundAudio,
  registerPendingSoundAudio,
} from '../../utils/soundSticker.js';

// Menyimpan pasangan sementara per user (TTL 5 menit) untuk mode 2 langkah
const pendingMix = new Map();
const MIX_TTL_MS = 5 * 60 * 1000;

function getVisualAndAudioFromMsg(msg) {
  const m = unwrapMessage(msg.message);
  if (!m) return { visual: null, audio: null };

  let visual = null;
  let audio = null;

  const attachIfMedia = (content, raw) => {
    if (!content) return;
    if (!visual && (content.imageMessage || content.stickerMessage)) {
      visual = { content, rawMessage: raw };
    }
    if (!audio && content.audioMessage) {
      audio = { content, rawMessage: raw };
    }
  };

  attachIfMedia(m, msg);

  const ctx = m.imageMessage?.contextInfo || m.extendedTextMessage?.contextInfo || m.audioMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (quoted) {
    const quotedRaw = {
      key: {
        remoteJid: msg.key.remoteJid,
        id: ctx.stanzaId,
        participant: ctx.participant,
      },
      message: quoted,
    };
    attachIfMedia(quoted, quotedRaw);
  }

  return { visual, audio };
}

async function buildStickerBuffer(visualTarget, logger) {
  const buf = await downloadMediaMessage(visualTarget.rawMessage, 'buffer', {}, { logger });
  if (visualTarget.content.stickerMessage) {
    return addStickerExif(buf);
  }
  return imageToSticker(buf);
}

export async function handleMixSound({ sock, remoteJid, msg, logger, senderJid }) {
  const userKey = `${remoteJid}:${senderJid}`;
  const existing = pendingMix.get(userKey);
  if (existing && Date.now() - existing.updatedAt > MIX_TTL_MS) {
    pendingMix.delete(userKey);
  }

  const { visual, audio } = getVisualAndAudioFromMsg(msg);
  const current = pendingMix.get(userKey) || { stickerBuffer: null, opusBuffer: null };

  if (!visual && !audio) {
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          'Cara pakai *.mixsound*:',
          '1️⃣ Kirim foto dengan caption *.mixsound* sambil membalas (reply) Voice Note/audio.',
          '2️⃣ Atau 2 langkah: balas foto/stiker dengan *.mixsound*, lalu balas Voice Note/audio dengan *.mixsound*.',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    let stickerBuffer = current.stickerBuffer;
    let opusBuffer = current.opusBuffer;

    if (visual) {
      stickerBuffer = await buildStickerBuffer(visual, logger);
    }
    if (audio) {
      const rawAudio = await downloadMediaMessage(audio.rawMessage, 'buffer', {}, { logger });
      opusBuffer = await audioBufferToOpus(rawAudio);
    }

    if (!stickerBuffer || !opusBuffer) {
      pendingMix.set(userKey, {
        stickerBuffer,
        opusBuffer,
        updatedAt: Date.now(),
      });
      await reactMessage(sock, remoteJid, msg, '✅');
      const nextStep = !stickerBuffer
        ? 'Audio tersimpan! Sekarang balas *foto/stiker* dengan *.mixsound*.'
        : 'Foto/stiker tersimpan! Sekarang balas *Voice Note/audio* dengan *.mixsound*.';
      await sock.sendMessage(remoteJid, { text: nextStep }, { quoted: msg });
      return;
    }

    pendingMix.delete(userKey);

    const media = await prepareWAMessageMedia(
      { audio: opusBuffer, mimetype: 'audio/ogg; codecs=opus', ptt: false },
      { upload: sock.waUploadToServer }
    );
    const shaKey = registerPendingSoundAudio(stickerBuffer, media.audioMessage);
    try {
      await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
    } finally {
      clearPendingSoundAudio(shaKey);
    }
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal membuat mixsound:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Gagal menggabungkan foto/stiker dan audio menjadi Sound Sticker.' },
      { quoted: msg }
    );
  }
}
