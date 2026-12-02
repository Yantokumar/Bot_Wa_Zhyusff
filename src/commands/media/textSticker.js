import {
  bratVideoToSticker,
  iphoneQuoteToSticker,
  quoteChatToSticker,
  textToSticker,
} from '../../services/media.js';
import { reactMessage, unwrapMessage } from '../../utils/message.js';

function getQuotedTextAndName(msg) {
  const m = unwrapMessage(msg.message);
  const ctx = m?.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (!quoted) return null;
  const text = (quoted.conversation || quoted.extendedTextMessage?.text || '').trim();
  const sender = ctx?.participant?.split('@')[0] || 'User';
  return text ? { text, name: sender } : null;
}

export async function handleTextSticker({ sock, remoteJid, msg, cmd, args }) {
  const quoted = getQuotedTextAndName(msg);
  const text = args || quoted?.text || '';

  if (!text) {
    await sock.sendMessage(
      remoteJid,
      { text: `Contoh penggunaan: *${cmd} halo dunia* (atau balas pesan teks dengan *${cmd}*)` },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    let stickerBuffer;
    if (cmd === '.qc' || cmd === '.iqc') {
      const senderName = quoted?.name || msg.pushName || 'User';
      stickerBuffer = cmd === '.iqc'
        ? await iphoneQuoteToSticker({ name: senderName, text })
        : await quoteChatToSticker({ name: senderName, text });
    } else if (cmd === '.bratvid') {
      stickerBuffer = await bratVideoToSticker(text);
    } else {
      const style = cmd === '.ttp' ? 'ttp' : 'brat';
      stickerBuffer = await textToSticker(text, { style });
    }

    await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error(`Gagal membuat stiker ${cmd}:`, err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(remoteJid, { text: 'Gagal membuat stiker teks.' }, { quoted: msg });
  }
}
