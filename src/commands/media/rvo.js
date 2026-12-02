import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { reactMessage, unwrapMessage } from '../../utils/message.js';

export async function handleRvo({ sock, remoteJid, msg, logger }) {
  const m = unwrapMessage(msg.message);
  const ctx = m?.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);

  if (!quoted || (!quoted.imageMessage && !quoted.videoMessage && !quoted.audioMessage)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Balas (reply) pesan foto, video, atau audio *sekali lihat (ViewOnce)* dengan *.rvo*' },
      { quoted: msg }
    );
    return;
  }

  const rawMessage = {
    key: {
      remoteJid,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: quoted,
  };

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const buffer = await downloadMediaMessage(rawMessage, 'buffer', {}, { logger });

    if (quoted.imageMessage) {
      await sock.sendMessage(
        remoteJid,
        { image: buffer, caption: quoted.imageMessage.caption || '' },
        { quoted: msg }
      );
    } else if (quoted.videoMessage) {
      await sock.sendMessage(
        remoteJid,
        { video: buffer, caption: quoted.videoMessage.caption || '' },
        { quoted: msg }
      );
    } else if (quoted.audioMessage) {
      await sock.sendMessage(
        remoteJid,
        {
          audio: buffer,
          mimetype: quoted.audioMessage.mimetype || 'audio/mpeg',
          ptt: Boolean(quoted.audioMessage.ptt),
        },
        { quoted: msg }
      );
    }

    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal membuka ViewOnce:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Gagal mengambil media ViewOnce tersebut.' },
      { quoted: msg }
    );
  }
}
