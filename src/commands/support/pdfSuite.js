import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { isOwner } from '../../config.js';
import {
  compressPdf,
  lockPdf,
  mergePdfs,
  pdfToImages,
  pdfToText,
  rotatePdf,
  splitPdf,
  unlockPdf,
} from '../../services/pythonBridge.js';
import { reactMessage, unwrapMessage } from '../../utils/message.js';

const MERGE_TTL_MS = 15 * 60 * 1000;
const MAX_MERGE_FILES = 15;
const mergeQueues = new Map();

function getTargetPdf(msg) {
  const m = unwrapMessage(msg.message);
  if (!m) return null;

  const isPdfDoc = (doc) =>
    Boolean(
      doc &&
        ((doc.mimetype || '').toLowerCase().includes('pdf') ||
          (doc.fileName || '').toLowerCase().endsWith('.pdf'))
    );

  if (isPdfDoc(m.documentMessage)) {
    return { doc: m.documentMessage, rawMessage: msg };
  }

  const ctx = m.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (quoted && isPdfDoc(quoted.documentMessage)) {
    return {
      doc: quoted.documentMessage,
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

function getMergeQueue(key) {
  const item = mergeQueues.get(key);
  if (!item) return null;
  if (Date.now() - item.updatedAt > MERGE_TTL_MS) {
    mergeQueues.delete(key);
    return null;
  }
  return item;
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function cleanPdfName(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
  return cleaned || fallback;
}

export async function handlePdfSuite({ sock, remoteJid, msg, logger, cmd, args, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Fitur PDF Support Menu ini khusus untuk penggunaan pribadi Owner.' },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.mergepdf') {
    const userKey = `${remoteJid}:${senderJid}`;
    const trimmed = (args || '').trim();
    const [first = '', ...rest] = trimmed ? trimmed.split(/\s+/) : [];
    const sub = first.toLowerCase();

    if (sub === 'batal' || sub === 'reset' || sub === 'clear') {
      mergeQueues.delete(userKey);
      await sock.sendMessage(remoteJid, { text: '🗑️ Antrean penggabungan PDF dibersihkan.' }, { quoted: msg });
      return;
    }

    if (sub === 'buat' || sub === 'selesai' || sub === 'done') {
      const queue = getMergeQueue(userKey);
      if (!queue || queue.files.length < 2) {
        await sock.sendMessage(
          remoteJid,
          { text: 'Minimal kumpulkan 2 file PDF dengan *.mergepdf add* sebelum digabungkan.' },
          { quoted: msg }
        );
        return;
      }

      const fileName = cleanPdfName(rest.join(' '), `Gabungan-${Date.now()}`);
      await reactMessage(sock, remoteJid, msg, '⏳');
      try {
        const res = await mergePdfs(queue.files);
        if (!res.ok) {
          await reactMessage(sock, remoteJid, msg, '❌');
          await sock.sendMessage(remoteJid, { text: res.error || 'Gagal menggabungkan PDF.' }, { quoted: msg });
          return;
        }
        mergeQueues.delete(userKey);
        await sock.sendMessage(
          remoteJid,
          {
            document: res.buffer,
            fileName: `${fileName}.pdf`,
            mimetype: 'application/pdf',
            caption: `📑 *${fileName}.pdf* (${res.pages} halaman digabungkan)`,
          },
          { quoted: msg }
        );
        await reactMessage(sock, remoteJid, msg, '✅');
      } catch (err) {
        console.error('Gagal mergepdf:', err);
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: 'Gagal menggabungkan file PDF.' }, { quoted: msg });
      }
      return;
    }

    const target = getTargetPdf(msg);
    if (!target || (sub && sub !== 'add' && sub !== 'tambah')) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            'Cara pakai *.mergepdf*:',
            '1️⃣ Kirim/balas tiap file PDF dengan *.mergepdf add*',
            '2️⃣ Setelah semua masuk, ketik *.mergepdf buat [nama_file]*',
            '3️⃣ Batalkan antrean: *.mergepdf batal*',
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const queue = getMergeQueue(userKey) || { files: [], updatedAt: Date.now() };
      if (queue.files.length >= MAX_MERGE_FILES) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(
          remoteJid,
          { text: `Maksimal ${MAX_MERGE_FILES} file PDF. Ketik *.mergepdf buat [nama]* sekarang.` },
          { quoted: msg }
        );
        return;
      }
      queue.files.push(buffer);
      queue.updatedAt = Date.now();
      mergeQueues.set(userKey, queue);

      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        {
          text: `📄 PDF ke-*${queue.files.length}* ditambahkan.\nKirim/balas PDF lain dengan *.mergepdf add*, atau ketik *.mergepdf buat [nama_file]*.`,
        },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal menambahkan PDF ke antrean:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengunduh file PDF tersebut.' }, { quoted: msg });
    }
    return;
  }

  const target = getTargetPdf(msg);
  if (!target) {
    await sock.sendMessage(
      remoteJid,
      { text: `Kirim atau balas (reply) file dokumen *PDF* dengan perintah *${cmd}*` },
      { quoted: msg }
    );
    return;
  }

  const baseName = cleanPdfName(target.doc.fileName, 'dokumen');

  if (cmd === '.splitpdf') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan halaman yang ingin diambil.\nContoh: *.splitpdf 1-5* atau *.splitpdf 2,4,6-8*' },
        { quoted: msg }
      );
      return;
    }
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await splitPdf(buffer, args.trim());
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal memotong PDF.' }, { quoted: msg });
        return;
      }
      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: `${baseName}-split.pdf`,
          mimetype: 'application/pdf',
          caption: `✂️ *${baseName}-split.pdf* (${res.pages} halaman)`,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal splitpdf:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal memotong halaman PDF.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.komprespdf') {
    const level = ['ringan', 'sedang', 'kuat'].includes(args.trim().toLowerCase())
      ? args.trim().toLowerCase()
      : 'sedang';
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await compressPdf(buffer, level);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal mengompres PDF.' }, { quoted: msg });
        return;
      }
      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: `${baseName}-kompres.pdf`,
          mimetype: 'application/pdf',
          caption: `📦 Kompresi PDF (${level}): *${formatBytes(buffer.length)}* → *${formatBytes(res.buffer.length)}*`,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal komprespdf:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengompres file PDF.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.pdf2img') {
    const spec = args.trim() || 'all';
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await pdfToImages(buffer, spec);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal mengubah PDF ke gambar.' }, { quoted: msg });
        return;
      }
      for (let i = 0; i < res.buffers.length; i++) {
        const opt = i === 0 ? { quoted: msg } : {};
        await sock.sendMessage(
          remoteJid,
          {
            image: res.buffers[i],
            caption: i === 0 ? `🖼️ Halaman PDF (${res.buffers.length} dari ${res.totalPages} hal.)` : undefined,
          },
          opt
        );
      }
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal pdf2img:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengonversi PDF ke gambar.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.rotatepdf') {
    const [angleRaw = '90', specRaw = 'all'] = args.trim().split(/\s+/);
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await rotatePdf(buffer, angleRaw, specRaw);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal memutar PDF.' }, { quoted: msg });
        return;
      }
      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: `${baseName}-rotate.pdf`,
          mimetype: 'application/pdf',
          caption: `🔄 PDF diputar ${angleRaw}° (${res.pages} halaman).`,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal rotatepdf:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal memutar halaman PDF.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.lockpdf' || cmd === '.unlockpdf') {
    const password = args.trim();
    if (!password) {
      await sock.sendMessage(
        remoteJid,
        { text: `Masukkan password.\nContoh: *${cmd} rahasia123*` },
        { quoted: msg }
      );
      return;
    }
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = cmd === '.lockpdf' ? await lockPdf(buffer, password) : await unlockPdf(buffer, password);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Operasi password PDF gagal.' }, { quoted: msg });
        return;
      }
      const suffix = cmd === '.lockpdf' ? 'locked' : 'unlocked';
      const label = cmd === '.lockpdf' ? '🔒 PDF berhasil dikunci.' : '🔓 Kunci PDF berhasil dibuka.';
      await sock.sendMessage(
        remoteJid,
        {
          document: res.buffer,
          fileName: `${baseName}-${suffix}.pdf`,
          mimetype: 'application/pdf',
          caption: label,
        },
        { quoted: msg }
      );
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error(`Gagal ${cmd}:`, err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal memproses proteksi password PDF.' }, { quoted: msg });
    }
    return;
  }

  if (cmd === '.pdf2text') {
    const spec = args.trim() || 'all';
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const buffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
      const res = await pdfToText(buffer, spec);
      if (!res.ok) {
        await reactMessage(sock, remoteJid, msg, '❌');
        await sock.sendMessage(remoteJid, { text: res.error || 'Gagal mengekstrak teks PDF.' }, { quoted: msg });
        return;
      }
      if (res.text.length > 3500) {
        await sock.sendMessage(
          remoteJid,
          {
            document: Buffer.from(res.text, 'utf8'),
            fileName: `${baseName}.txt`,
            mimetype: 'text/plain',
            caption: `📝 Teks PDF diekstrak (${res.pages} halaman).`,
          },
          { quoted: msg }
        );
      } else {
        await sock.sendMessage(
          remoteJid,
          { text: `📝 *Teks PDF (${res.pages} halaman):*\n\n${res.text}` },
          { quoted: msg }
        );
      }
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      console.error('Gagal pdf2text:', err);
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(remoteJid, { text: 'Gagal mengekstrak teks dari PDF.' }, { quoted: msg });
    }
  }
}
