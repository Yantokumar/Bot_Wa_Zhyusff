import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { isOwner } from '../../config.js';
import { imagesToPdf, scanDocumentImage } from '../../services/pythonBridge.js';
import { getTargetMedia, reactMessage } from '../../utils/message.js';

const PDF_QUEUE_TTL_MS = 15 * 60 * 1000;
const MAX_PDF_PAGES = 30;
const pdfQueues = new Map();

function sanitizeFilename(raw, fallback = 'dokumen') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  return cleaned || fallback;
}

function getQueue(key) {
  const item = pdfQueues.get(key);
  if (!item) return null;
  if (Date.now() - item.updatedAt > PDF_QUEUE_TTL_MS) {
    pdfQueues.delete(key);
    return null;
  }
  return item;
}

export async function handleSupportDocs({ sock, remoteJid, msg, logger, cmd, args, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Fitur Support Menu ini khusus untuk penggunaan pribadi Owner.' },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.docscan') {
    const target = getTargetMedia(msg);
    if (!target?.content?.imageMessage) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            'Kirim foto dokumen/catatan dengan caption *.docscan*, atau balas (reply) foto dengan *.docscan*',
            'Gunakan *.docscan warna* jika ingin mempertahankan warna tinta/diagram.',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    const colorMode = /\b(warna|color)\b/i.test(args);
    await reactMessage(sock, remoteJid, msg, '⏳');

    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await scanDocumentImage(buffer, { colorMode });
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal memindai dokumen.' }, { quoted: msg });
        return;
      }

      const modeLabel = colorMode ? 'Warna' : 'Hitam-Putih Tajam';
      const cropLabel = res.cropped ? ' & sudut kertas dirapikan' : '';
      await sock.sendMessage(
        remoteJid,
        {
          image: res.buffer,
          caption: `📄 *Hasil Scan Dokumen* (${modeLabel}${cropLabel})`,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal docscan:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal memindai dokumen.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.topdf') {
    const userKey = `${remoteJid}:${senderJid}`;
    const trimmed = (args || '').trim();
    const [firstToken = '', ...restTokens] = trimmed ? trimmed.split(/\s+/) : [];
    const sub = firstToken.toLowerCase();

    if (sub === 'batal' || sub === 'reset' || sub === 'clear') {
      pdfQueues.delete(userKey);
      await sock.sendMessage(remoteJid, { text: '🗑️ Antrean halaman PDF dibersihkan.' }, { quoted: msg });
      return;
    }

    if (sub === 'buat' || sub === 'selesai' || sub === 'done') {
      const queue = getQueue(userKey);
      if (!queue || queue.pages.length === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: 'Belum ada foto di antrean. Kirim/balas foto dengan *.topdf add* terlebih dahulu.' },
          { quoted: msg }
        );
        return;
      }

      const fileName = sanitizeFilename(restTokens.join(' '), `Tugas-${Date.now()}`);
      await reactMessage(sock, remoteJid, msg, '⏳');
      try {
        const res = await imagesToPdf(queue.pages);
        if (!res.ok) {
          await reactMessage(sock, remoteJid, msg, '❌');
          await sock.sendMessage(remoteJid, { text: res.error || 'Gagal membuat PDF.' }, { quoted: msg });
          return;
        }

        pdfQueues.delete(userKey);
        await sock.sendMessage(
          remoteJid,
          {
            document: res.buffer,
            fileName: `${fileName}.pdf`,
            mimetype: 'application/pdf',
            caption: `📑 *${fileName}.pdf* (${res.pages} halaman)`,
          },
          { quoted: msg }
        );
        await reactMessage(sock, remoteJid, msg, '✅');
      } catch (err) {
        console.error('Gagal menggabungkan PDF:', err);
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: 'Gagal membuat file PDF.' }, { quoted: msg });
      }
      return;
    }

    const target = getTargetMedia(msg);
    if (!target?.content?.imageMessage) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            'Cara pakai *.topdf*:',
            '1️⃣ *1 Foto langsung jadi PDF:* Kirim/balas foto dengan *.topdf [nama_file]*',
            '2️⃣ *Banyak Foto jadi 1 PDF:*',
            '   • Kirim/balas tiap foto dengan *.topdf add*',
            '   • Setelah semua masuk, ketik *.topdf buat [nama_file]*',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');

    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });

      if (sub === 'add' || sub === 'tambah') {
        const queue = getQueue(userKey) || { pages: [], updatedAt: Date.now() };
        if (queue.pages.length >= MAX_PDF_PAGES) {
          await reactMessage(sock, remoteJid, msg, '❌');
          await sock.sendMessage(
            remoteJid,
            { text: `Maksimal ${MAX_PDF_PAGES} halaman per PDF. Ketik *.topdf buat <nama>* untuk menggabungkan.` },
            { quoted: msg }
          );
          return;
        }
        queue.pages.push(buffer);
        queue.updatedAt = Date.now();
        pdfQueues.set(userKey, queue);

        await reactMessage(sock, remoteJid, msg, '✅');
        await sock.sendMessage(
          remoteJid,
          {
            text: `📄 Halaman ke-*${queue.pages.length}* ditambahkan.\nKirim foto lagi dengan *.topdf add*, atau ketik *.topdf buat [nama_file]* untuk membuat PDF.`,
          },
          { quoted: msg }
        );
        return;
      }

      const fileName = sanitizeFilename(trimmed, `Dokumen-${Date.now()}`);
      const res = await imagesToPdf([buffer]);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal membuat PDF.' }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: `${fileName}.pdf`,
          mimetype: 'application/pdf',
          caption: `📑 *${fileName}.pdf* (1 halaman)`,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal memproses topdf:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengonversi foto menjadi PDF.' }, { quoted: msg });
    }
  }
}
