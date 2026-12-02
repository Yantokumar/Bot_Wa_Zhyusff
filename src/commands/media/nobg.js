import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { imageToSticker, removeImageBackground } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleNoBg({ sock, remoteJid, msg, logger }) {
  const target = getTargetMedia(msg);
  if (!target || !target.content.imageMessage) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Kirim foto dengan caption *.nobg*, atau balas (reply) foto dengan *.nobg* / *.removebg*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const transparentPng = await removeImageBackground(buffer);
    const stickerBuffer = await imageToSticker(transparentPng, { contain: true });
    await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal menghapus background:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Maaf, gagal menghapus background foto tersebut.' },
      { quoted: msg }
    );
  }
}
