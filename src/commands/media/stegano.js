import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { hideMessageInImage, readMessageFromImage } from '../../services/pythonBridge.js';
import { reactMessage, unwrapMessage } from '../../utils/message.js';

function getImageOrPngDocument(msg) {
  const m = unwrapMessage(msg.message);
  if (!m) return null;

  const isImageDoc = (doc) => Boolean(doc && (doc.mimetype || '').startsWith('image/'));

  if (m.imageMessage || isImageDoc(m.documentMessage)) {
    return { content: m, rawMessage: msg };
  }

  const ctx = m.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (quoted && (quoted.imageMessage || isImageDoc(quoted.documentMessage))) {
    return {
      content: quoted,
      rawMessage: {
        key: {
          remoteJid: msg.key.remoteJid,
          id: ctx.stanzaId,
          participant: ctx.participant,
        },
        message: quoted,
      },
    };
  }

  return null;
}

export async function handleStegano({ sock, remoteJid, msg, logger, cmd, args }) {
  const target = getImageOrPngDocument(msg);

  if (cmd === '.sisip') {
    if (!target || !args) {
      await sock.sendMessage(
        remoteJid,
        {
          text: 'Kirim/balas foto dengan *.sisip <pesan rahasia>*\nContoh: *.sisip Password WiFi: kopienak123*\n_Catatan: Hasil dikirim sebagai dokumen PNG agar pesan rahasia tidak rusak oleh kompresi WhatsApp._',
        },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await hideMessageInImage(buffer, args);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal menyisipkan pesan.' }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: 'rahasia.png',
          mimetype: 'image/png',
          caption: '🕵️ Pesan rahasia berhasil disisipkan ke gambar PNG ini.\n_Balas file ini dengan *.bacasisip* untuk membacanya._',
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal menyisipkan pesan (sisip):', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal menyisipkan pesan ke gambar.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.bacasisip') {
    if (!target) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Balas (reply) dokumen gambar PNG hasil *.sisip* dengan *.bacasisip*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await readMessageFromImage(buffer);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Pesan rahasia tidak ditemukan.' }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        { text: `🕵️ *Pesan Rahasia Terdeteksi:*\n${res.text}` },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal membaca pesan sisipan:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal membaca pesan rahasia dari gambar.' }, { quoted: msg });
    }
  }
}
