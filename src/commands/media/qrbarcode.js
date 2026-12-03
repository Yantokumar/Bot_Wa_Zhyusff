import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { generateBarcodeBuffer, readQrFromBuffer } from '../../services/pythonBridge.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

export async function handleQrAndBarcode({ sock, remoteJid, msg, logger, cmd, args }) {
  if (cmd === '.readqr') {
    const target = getTargetMedia(msg);
    if (!target || (!target.content.imageMessage && !target.content.stickerMessage)) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Kirim foto QR Code dengan caption *.readqr*, atau balas (reply) foto QR Code dengan *.readqr*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await readQrFromBuffer(buffer);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'QR Code tidak terbaca.' }, { quoted: msg });
        return;
      }

      const content = res.texts.length === 1
        ? res.texts[0]
        : res.texts.map((t, i) => `${i + 1}. ${t}`).join('\n');
      await sock.sendMessage(
        remoteJid,
        { text: `🔍 *Hasil Scan QR Code:*\n${content}` },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal membaca QR Code:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal memindai QR Code.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.barcode') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan teks atau angka untuk barcode.\nContoh: *.barcode BOT-ZHYUSFF-001*' },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const res = await generateBarcodeBuffer(args);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal membuat barcode.' }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        { image: res.buffer, caption: `🏷️ *Barcode (Code128):* ${args}` },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal membuat barcode:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(
        remoteJid,
        { text: 'Gagal membuat barcode. Pastikan teks hanya berisi karakter ASCII standar.' },
        { quoted: msg }
      );
    }
  }
}
