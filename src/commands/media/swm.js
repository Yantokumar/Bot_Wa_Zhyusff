import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { BOT_NAME, getDefaultStickerAuthor } from '../../config.js';
import { addStickerExif, stripStickerExif } from '../../services/media.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleSwm({ sock, remoteJid, msg, logger, cmd, args }) {
  const target = getTargetMedia(msg);
  if (!target?.content?.stickerMessage) {
    const usage = cmd === '.snwm'
      ? 'Balas (reply) stiker dengan *.snwm* untuk menghapus watermark pack/author.'
      : 'Balas (reply) stiker dengan format: *.swm NamaPack|NamaAuthor*';
    await sock.sendMessage(remoteJid, { text: usage }, { quoted: msg });
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });

    let result;
    if (cmd === '.snwm') {
      result = await stripStickerExif(buffer);
    } else {
      const [packRaw, authorRaw] = args.split('|');
      const packname = packRaw?.trim() || BOT_NAME;
      const author = authorRaw?.trim() || getDefaultStickerAuthor();
      result = await addStickerExif(buffer, packname, author);
    }

    await sock.sendMessage(remoteJid, { sticker: result }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error(`Gagal memproses ${cmd}:`, err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: cmd === '.snwm' ? 'Gagal menghapus watermark stiker.' : 'Gagal mengubah watermark stiker.' },
      { quoted: msg }
    );
  }
}
