import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

function getMediaMeta(content) {
  if (content.imageMessage) return { ext: 'jpg', mime: content.imageMessage.mimetype || 'image/jpeg' };
  if (content.videoMessage) return { ext: 'mp4', mime: content.videoMessage.mimetype || 'video/mp4' };
  if (content.audioMessage) return { ext: 'ogg', mime: content.audioMessage.mimetype || 'audio/ogg' };
  if (content.stickerMessage) return { ext: 'webp', mime: 'image/webp' };
  return { ext: 'bin', mime: 'application/octet-stream' };
}

async function uploadToCatbox(buffer, filename, mime) {
  const form = new FormData();
  form.append('reqtype', 'fileupload');
  form.append('fileToUpload', new Blob([buffer], { type: mime }), filename);

  const res = await fetch('https://catbox.moe/user/api.php', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const text = (await res.text()).trim();
  if (!res.ok || !/^https?:\/\//i.test(text)) {
    throw new Error(`Upload catbox gagal (${res.status})`);
  }
  return text;
}

export async function handleToUrl({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (
    !target ||
    (!target.content.imageMessage &&
      !target.content.videoMessage &&
      !target.content.audioMessage &&
      !target.content.stickerMessage)
  ) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim atau balas (reply) foto, video, audio, atau stiker dengan *.tourl*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const { ext, mime } = getMediaMeta(target.content);
    const url = await uploadToCatbox(buffer, `upload-${Date.now()}.${ext}`, mime);

    await sock.sendMessage(
      remoteJid,
      { text: `🔗 *Link Media:*\n${url}` },
      { quoted: msg }
    );
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal upload media (tourl):', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Gagal mengunggah media menjadi link. Pastikan ukuran file tidak terlalu besar.' },
      { quoted: msg }
    );
  }
}
