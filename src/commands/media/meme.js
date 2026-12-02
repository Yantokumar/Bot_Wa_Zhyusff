import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { memeToSticker } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleMeme({ sock, remoteJid, msg, logger, args }) {
  const target = getTargetMedia(msg);
  if (!target || (!target.content.imageMessage && !target.content.stickerMessage)) {
    await sock.sendMessage(
      remoteJid,
      {
        text: 'Kirim/balas foto dengan *.meme teks atas | teks bawah*\nContoh: *.meme KETIKA KODE | LANGSUNG JALAN*',
      },
      { quoted: msg }
    );
    return;
  }

  if (!args) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Masukkan teks meme! Contoh: *.meme KETIKA KODE | LANGSUNG JALAN*' },
      { quoted: msg }
    );
    return;
  }

  const parts = args.split('|').map((s) => s.trim());
  const topText = parts.length > 1 ? parts[0] : '';
  const bottomText = parts.length > 1 ? parts.slice(1).join(' ') : parts[0];

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
    const stickerBuffer = await memeToSticker(buffer, { topText, bottomText });
    await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal membuat stiker meme:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(remoteJid, { text: 'Gagal membuat stiker meme.' }, { quoted: msg });
  }
}
