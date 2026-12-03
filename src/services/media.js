import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import WebP from 'node-webpmux';
import sharp from 'sharp';
import {
  MAX_SOUND_AUDIO_BYTES,
  MAX_STICKER_BYTES,
} from '../config.js';
import { getStickerWatermark } from '../utils/botStore.js';

const execFileAsync = promisify(execFile);

/**
 * Menjalankan proses ffmpeg dengan file sementara input/output yang otomatis dibersihkan.
 */
async function withTempFiles(prefix, inputExt, outputExt, inputBuffer, fn) {
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static tidak ditemukan.');
  }
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = os.tmpdir();
  const inputPath = path.join(tmpDir, `${prefix}-in-${id}.${inputExt}`);
  const outputPath = path.join(tmpDir, `${prefix}-out-${id}.${outputExt}`);

  try {
    await fs.writeFile(inputPath, inputBuffer);
    return await fn(inputPath, outputPath);
  } finally {
    await Promise.allSettled([fs.unlink(inputPath), fs.unlink(outputPath)]);
  }
}

/**
 * Menambahkan metadata EXIF WhatsApp (nama pack & pembuat) ke buffer WebP.
 */
export async function addStickerExif(webpBuffer, packname, author) {
  const defaults = await getStickerWatermark();
  const resolvedPack = packname || defaults.packname;
  const resolvedAuthor = author || defaults.author;

  const img = new WebP.Image();
  await img.load(webpBuffer);

  const json = {
    'sticker-pack-id': 'com.botwa.sticker',
    'sticker-pack-name': resolvedPack,
    'sticker-pack-publisher': resolvedAuthor,
    emojis: ['✨'],
  };

  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuffer = Buffer.from(JSON.stringify(json), 'utf8');
  const exif = Buffer.concat([exifAttr, jsonBuffer]);
  exif.writeUIntLE(jsonBuffer.length, 14, 4);

  img.exif = exif;
  return img.save(null);
}

const SHARP_POSITION_MAP = {
  center: 'centre',
  top: 'top',
  bottom: 'bottom',
  left: 'left',
  right: 'right',
};

function getFfmpegCropFilter(size, focus = 'center') {
  switch (focus) {
    case 'top':
      return `crop=${size}:${size}:(iw-ow)/2:0`;
    case 'bottom':
      return `crop=${size}:${size}:(iw-ow)/2:ih-oh`;
    case 'left':
      return `crop=${size}:${size}:0:(ih-oh)/2`;
    case 'right':
      return `crop=${size}:${size}:iw-ow:(ih-oh)/2`;
    default:
      return `crop=${size}:${size}`;
  }
}

/**
 * Mengubah buffer gambar (JPG/PNG/WebP) menjadi stiker WebP 512x512.
 * Default crop 1:1 di tengah; mendukung focus ('center'|'top'|'bottom'|'left'|'right') atau contain=true.
 */
export async function imageToSticker(imageBuffer, options = {}) {
  const fit = options.contain ? 'contain' : 'cover';
  const position = SHARP_POSITION_MAP[options.focus] || 'centre';
  const webpBuffer = await sharp(imageBuffer)
    .rotate()
    .resize(512, 512, {
      fit,
      position,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 85 })
    .toBuffer();

  return addStickerExif(webpBuffer, options.packname, options.author);
}

/**
 * Mengubah buffer video/GIF menjadi stiker WebP animasi 512x512 (crop 1:1 sesuai fokus).
 * Default maks. 8 detik; mendukung options.durationSeconds hingga 30 detik sambil menjaga ukuran < 900 KB.
 */
export async function videoToSticker(videoBuffer, options = {}) {
  const customDuration = Number(options.durationSeconds);
  const hasCustom = Number.isFinite(customDuration) && customDuration > 0;
  const targetSec = hasCustom ? Math.min(30, Math.max(1, Math.round(customDuration))) : 8;

  const presets = hasCustom
    ? [
        {
          seconds: String(targetSec),
          fps: targetSec > 12 ? 10 : 15,
          contentSize: targetSec > 15 ? 384 : 512,
          quality: targetSec > 15 ? '35' : '50',
        },
        { seconds: String(targetSec), fps: targetSec > 15 ? 8 : 12, contentSize: 320, quality: '25' },
        { seconds: String(targetSec), fps: 6, contentSize: 256, quality: '18' },
        { seconds: String(targetSec), fps: 5, contentSize: 200, quality: '12' },
      ]
    : [
        { seconds: '8', fps: 15, contentSize: 512, quality: '50' },
        { seconds: '7', fps: 12, contentSize: 512, quality: '35' },
        { seconds: '6', fps: 10, contentSize: 384, quality: '28' },
        { seconds: '5', fps: 8, contentSize: 320, quality: '20' },
      ];

  const bestBuffer = await withTempFiles('wa-vid', 'mp4', 'webp', videoBuffer, async (inputPath, outputPath) => {
    let result = null;
    for (const preset of presets) {
      const vf = [
        `scale=${preset.contentSize}:${preset.contentSize}:force_original_aspect_ratio=increase`,
        getFfmpegCropFilter(preset.contentSize, options.focus),
        ...(preset.contentSize !== 512 ? ['scale=512:512'] : []),
        `fps=${preset.fps}`,
      ].join(',');

      await execFileAsync(ffmpegPath, [
        '-y',
        '-i', inputPath,
        '-t', preset.seconds,
        '-an',
        '-vf', vf,
        '-vcodec', 'libwebp',
        '-loop', '0',
        '-preset', 'default',
        '-lossless', '0',
        '-q:v', preset.quality,
        outputPath,
      ]);

      result = await fs.readFile(outputPath);
      if (result.length <= MAX_STICKER_BYTES) {
        break;
      }
    }
    return result;
  });

  return addStickerExif(bestBuffer, options.packname, options.author);
}

/**
 * Mengekstrak trek audio dari video menjadi OGG Opus (default maks. 8 detik, custom hingga 30 detik, < 950 KB).
 * Mengembalikan null jika video tidak bersuara.
 */
export async function extractAudioOpus(videoBuffer, { durationSeconds = 8 } = {}) {
  const targetSec = Math.min(30, Math.max(1, Math.round(Number(durationSeconds) || 8)));
  const bitrate = targetSec > 15 ? '32k' : targetSec > 8 ? '48k' : '64k';

  try {
    return await withTempFiles('wa-aud', 'mp4', 'ogg', videoBuffer, async (inputPath, outputPath) => {
      await execFileAsync(ffmpegPath, [
        '-y',
        '-i', inputPath,
        '-t', String(targetSec),
        '-vn',
        '-map', '0:a:0',
        '-c:a', 'libopus',
        '-b:a', bitrate,
        outputPath,
      ]);

      const oggBuffer = await fs.readFile(outputPath);
      if (oggBuffer.length === 0 || oggBuffer.length > MAX_SOUND_AUDIO_BYTES) {
        return null;
      }
      return oggBuffer;
    });
  } catch {
    return null;
  }
}

/**
 * Membuat stiker kartu visual gelombang suara dari pesan audio / voice note.
 */
export async function audioToSticker({ durationSeconds = 0, isVoiceNote = false, packname, author } = {}) {
  const mins = Math.floor(durationSeconds / 60);
  const secs = Math.floor(durationSeconds % 60);
  const durationLabel = durationSeconds > 0
    ? `${mins}:${String(secs).padStart(2, '0')}`
    : 'AUDIO';
  const title = isVoiceNote ? 'VOICE NOTE' : 'AUDIO STICKER';

  const barHeights = [34, 62, 95, 48, 118, 84, 130, 72, 108, 54, 90, 42];
  const barsSvg = barHeights
    .map((h, i) => {
      const x = 104 + i * 26;
      const y = 256 - Math.round(h / 2);
      return `<rect x="${x}" y="${y}" width="14" height="${h}" rx="7" fill="#25D366" />`;
    })
    .join('\n');

  const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <rect x="24" y="96" width="464" height="320" rx="44" fill="#111B21" stroke="#25D366" stroke-width="6"/>
      <text x="256" y="156" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#E9EDEF">${title}</text>
      ${barsSvg}
      <text x="256" y="368" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" font-weight="bold" fill="#25D366">${durationLabel}</text>
    </svg>
  `;

  const webpBuffer = await sharp(Buffer.from(svg))
    .resize(512, 512)
    .webp({ quality: 90 })
    .toBuffer();

  return addStickerExif(webpBuffer, packname, author);
}

/**
 * Mengubah stiker WebP kembali menjadi gambar PNG.
 */
export async function stickerToImage(stickerBuffer) {
  return sharp(stickerBuffer).png().toBuffer();
}

/**
 * Menghapus background gambar secara otomatis dan mengembalikan PNG transparan.
 * Jika REMOVE_BG_API_KEY tersedia di .env, gunakan remove.bg API; jika tidak, gunakan model lokal.
 */
export async function removeImageBackground(imageBuffer) {
  const pngBuffer = await sharp(imageBuffer).rotate().png().toBuffer();
  const apiKey = process.env.REMOVE_BG_API_KEY;

  if (apiKey) {
    const form = new FormData();
    form.append('image_file', new Blob([pngBuffer], { type: 'image/png' }), 'image.png');
    form.append('size', 'auto');

    const res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': apiKey },
      body: form,
    });
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  }

  const { removeBackground } = await import('@imgly/background-removal-node');
  const resultBlob = await removeBackground(new Blob([pngBuffer], { type: 'image/png' }));
  return Buffer.from(await resultBlob.arrayBuffer());
}

/**
 * Mengubah gambar tanpa background menjadi stiker WebP transparan 512x512.
 */
export async function transparentImageToSticker(pngBuffer, options = {}) {
  const webpBuffer = await sharp(pngBuffer)
    .resize(512, 512, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .webp({ quality: 90 })
    .toBuffer();

  return addStickerExif(webpBuffer, options.packname, options.author);
}

/**
 * Mengekstrak audio dari video menjadi MP3 (128 kbps).
 */
export async function videoToMp3(videoBuffer) {
  return withTempFiles('wa-mp3', 'mp4', 'mp3', videoBuffer, async (inputPath, outputPath) => {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-vn',
      '-map', '0:a:0',
      '-c:a', 'libmp3lame',
      '-b:a', '128k',
      outputPath,
    ]);
    return fs.readFile(outputPath);
  });
}

function escapeXml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapText(text, maxCharsPerLine) {
  const words = text.trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (`${current} ${word}`.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Membuat stiker teks bergaya .brat (background hijau/putih) atau .ttp (teks putih transparan).
 */
export async function textToSticker(text, { style = 'brat', packname, author } = {}) {
  const isBrat = style === 'brat';
  const fontSize = text.length > 45 ? 40 : text.length > 20 ? 52 : 66;
  const maxChars = text.length > 45 ? 18 : text.length > 20 ? 14 : 10;
  const lines = wrapText(text, maxChars).slice(0, 7);
  const lineHeight = Math.round(fontSize * 1.25);
  const startY = 256 - Math.round(((lines.length - 1) * lineHeight) / 2);

  const tspans = lines
    .map((line, idx) => `<tspan x="${isBrat ? 44 : 256}" y="${startY + idx * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = isBrat
    ? `
      <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
        <rect width="512" height="512" rx="36" fill="#FFFFFF"/>
        <text font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" fill="#000000" text-anchor="start">${tspans}</text>
      </svg>
    `
    : `
      <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
        <text font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800" fill="#FFFFFF" stroke="#000000" stroke-width="6" paint-order="stroke" text-anchor="middle">${tspans}</text>
      </svg>
    `;

  const webpBuffer = await sharp(Buffer.from(svg))
    .resize(512, 512)
    .webp({ quality: 90 })
    .toBuffer();

  return addStickerExif(webpBuffer, packname, author);
}

/**
 * Membuat stiker gelembung chat (.qc) bergaya WhatsApp.
 */
export async function quoteChatToSticker({ name = 'User', text, packname, author } = {}) {
  const lines = wrapText(text, 24).slice(0, 6);
  const lineHeight = 36;
  const boxHeight = Math.max(130, 96 + lines.length * lineHeight);
  const boxY = Math.max(40, Math.round((512 - boxHeight) / 2));
  const initial = escapeXml((name.trim()[0] || 'U').toUpperCase());

  const tspans = lines
    .map((line, idx) => `<tspan x="128" y="${boxY + 84 + idx * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <circle cx="56" cy="${boxY + 34}" r="30" fill="#25D366"/>
      <text x="56" y="${boxY + 44}" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#111B21">${initial}</text>
      <rect x="102" y="${boxY}" width="386" height="${boxHeight}" rx="26" fill="#202C33"/>
      <text x="128" y="${boxY + 40}" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#25D366">${escapeXml(name.slice(0, 24))}</text>
      <text font-family="Arial, sans-serif" font-size="28" fill="#E9EDEF">${tspans}</text>
    </svg>
  `;

  const webpBuffer = await sharp(Buffer.from(svg))
    .resize(512, 512)
    .webp({ quality: 90 })
    .toBuffer();

  return addStickerExif(webpBuffer, packname, author);
}

/**
 * Mengubah stiker animasi WebP menjadi video MP4.
 */
export async function stickerToVideo(webpBuffer) {
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static tidak ditemukan.');
  }

  const meta = await sharp(webpBuffer, { animated: true }).metadata();
  const pageCount = meta.pages || 1;
  if (pageCount <= 1) {
    throw new Error('Stiker ini tidak bergerak (statis). Gunakan .toimg untuk mengubah ke gambar.');
  }

  const avgDelayMs = meta.delay?.length
    ? meta.delay.reduce((a, b) => a + b, 0) / meta.delay.length
    : 67;
  const fps = Math.max(5, Math.min(30, Math.round(1000 / avgDelayMs)));

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = path.join(os.tmpdir(), `wa-tovid-${id}`);
  await fs.mkdir(tmpDir, { recursive: true });

  try {
    await Promise.all(
      Array.from({ length: pageCount }, (_, i) =>
        sharp(webpBuffer, { page: i })
          .png()
          .toFile(path.join(tmpDir, `frame-${String(i).padStart(4, '0')}.png`))
      )
    );

    const outputPath = path.join(tmpDir, 'output.mp4');
    await execFileAsync(ffmpegPath, [
      '-y',
      '-framerate', String(fps),
      '-i', path.join(tmpDir, 'frame-%04d.png'),
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-movflags', 'faststart',
      outputPath,
    ]);

    return await fs.readFile(outputPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Mengonversi buffer audio (VN/MP3/M4A/OGG) menjadi OGG Opus maks. 8 detik (< 950 KB).
 */
export async function audioBufferToOpus(audioBuffer) {
  return withTempFiles('wa-mixaud', 'audio', 'ogg', audioBuffer, async (inputPath, outputPath) => {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-t', '8',
      '-vn',
      '-c:a', 'libopus',
      '-b:a', '64k',
      outputPath,
    ]);
    const oggBuffer = await fs.readFile(outputPath);
    if (oggBuffer.length === 0 || oggBuffer.length > MAX_SOUND_AUDIO_BYTES) {
      throw new Error('Audio terlalu besar atau kosong setelah dikonversi.');
    }
    return oggBuffer;
  });
}

function buildBratSvg(partialText, referenceText = partialText) {
  const fontSize = referenceText.length > 45 ? 40 : referenceText.length > 20 ? 52 : 66;
  const maxChars = referenceText.length > 45 ? 18 : referenceText.length > 20 ? 14 : 10;
  const lines = wrapText(partialText, maxChars).slice(0, 7);
  const lineHeight = Math.round(fontSize * 1.25);
  const totalLines = wrapText(referenceText, maxChars).slice(0, 7).length;
  const startY = 256 - Math.round(((totalLines - 1) * lineHeight) / 2);

  const tspans = lines
    .map((line, idx) => `<tspan x="44" y="${startY + idx * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  return `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="512" rx="36" fill="#FFFFFF"/>
      <text font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="700" fill="#000000" text-anchor="start">${tspans}</text>
    </svg>
  `;
}

/**
 * Membuat stiker animasi WebP bergaya .brat yang memunculkan kata demi kata.
 */
export async function bratVideoToSticker(text, { packname, author } = {}) {
  if (!ffmpegPath) {
    throw new Error('ffmpeg-static tidak ditemukan.');
  }
  const words = text.trim().split(/\s+/).slice(0, 18);
  const fullText = words.join(' ');
  const frames = words.map((_, i) => words.slice(0, i + 1).join(' '));
  // Tambah jeda singkat di frame terakhir
  frames.push(fullText, fullText);

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = path.join(os.tmpdir(), `wa-bratvid-${id}`);
  await fs.mkdir(tmpDir, { recursive: true });

  try {
    await Promise.all(
      frames.map((frameText, i) => {
        const svg = buildBratSvg(frameText, fullText);
        return sharp(Buffer.from(svg))
          .resize(512, 512)
          .png()
          .toFile(path.join(tmpDir, `frame-${String(i).padStart(3, '0')}.png`));
      })
    );

    const outPath = path.join(tmpDir, 'brat.webp');
    await execFileAsync(ffmpegPath, [
      '-y',
      '-framerate', '3',
      '-i', path.join(tmpDir, 'frame-%03d.png'),
      '-vcodec', 'libwebp',
      '-loop', '0',
      '-preset', 'default',
      '-lossless', '0',
      '-q:v', '60',
      outPath,
    ]);

    const webpBuffer = await fs.readFile(outPath);
    return addStickerExif(webpBuffer, packname, author);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Menambahkan teks meme klasik (putih outline hitam) ke atas gambar dan menjadikannya stiker WebP.
 */
export async function memeToSticker(imageBuffer, { topText = '', bottomText = '', packname, author } = {}) {
  const buildMemeLines = (raw, startY, stepSign) => {
    if (!raw) return '';
    const upper = raw.trim().toUpperCase();
    const fontSize = upper.length > 26 ? 34 : 44;
    const lines = wrapText(upper, upper.length > 26 ? 18 : 14).slice(0, 3);
    const lineHeight = Math.round(fontSize * 1.15);

    const tspans = lines
      .map((line, i) => {
        const y = stepSign > 0
          ? startY + i * lineHeight
          : startY - (lines.length - 1 - i) * lineHeight;
        return `<tspan x="256" y="${y}">${escapeXml(line)}</tspan>`;
      })
      .join('');

    return `<text font-family="Impact, Arial Black, sans-serif" font-size="${fontSize}" font-weight="900" fill="#FFFFFF" stroke="#000000" stroke-width="8" paint-order="stroke" text-anchor="middle">${tspans}</text>`;
  };

  const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      ${buildMemeLines(topText, 56, 1)}
      ${buildMemeLines(bottomText, 482, -1)}
    </svg>
  `;

  const webpBuffer = await sharp(imageBuffer)
    .rotate()
    .resize(512, 512, { fit: 'cover', position: 'centre' })
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .webp({ quality: 85 })
    .toBuffer();

  return addStickerExif(webpBuffer, packname, author);
}

/**
 * Mengonversi audio atau video menjadi OGG Opus untuk Voice Note WhatsApp,
 * dengan opsi penguatan volume dalam desibel (dB).
 */
export async function mediaToVoiceNote(inputBuffer, { boostDb = 0 } = {}) {
  return withTempFiles('wa-vn', 'media', 'ogg', inputBuffer, async (inputPath, outputPath) => {
    const args = ['-y', '-i', inputPath, '-vn'];
    if (boostDb > 0) {
      args.push('-af', `volume=${boostDb}dB`);
    }
    args.push('-c:a', 'libopus', '-b:a', '64k', outputPath);

    await execFileAsync(ffmpegPath, args);
    const oggBuffer = await fs.readFile(outputPath);
    if (oggBuffer.length === 0) {
      throw new Error('Hasil konversi audio kosong.');
    }
    return oggBuffer;
  });
}

/**
 * Menghapus metadata EXIF (nama pack & author) dari stiker WebP.
 */
export async function stripStickerExif(webpBuffer) {
  const img = new WebP.Image();
  await img.load(webpBuffer);
  img.exif = Buffer.alloc(0);
  return img.save(null);
}

/**
 * Mempertajam dan melakukan upscale ringan gambar secara lokal menggunakan sharp.
 */
export async function enhanceImageHD(imageBuffer) {
  const meta = await sharp(imageBuffer).rotate().metadata();
  const width = meta.width || 512;
  const height = meta.height || 512;
  const maxDim = 2048;
  const scale = Math.min(2, maxDim / Math.max(width, height));
  const targetWidth = Math.max(width, Math.round(width * scale));
  const targetHeight = Math.max(height, Math.round(height * scale));

  return sharp(imageBuffer)
    .rotate()
    .resize(targetWidth, targetHeight, { kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 1.2, m1: 0.8, m2: 2.0 })
    .modulate({ saturation: 1.04 })
    .jpeg({ quality: 95, mozjpeg: true })
    .toBuffer();
}

/**
 * Membuat stiker gelembung chat bergaya iPhone / iMessage (.iqc).
 */
export async function iphoneQuoteToSticker({ name = 'User', text, packname, author } = {}) {
  const lines = wrapText(text, 24).slice(0, 6);
  const lineHeight = 34;
  const bubbleHeight = Math.max(92, 56 + lines.length * lineHeight);
  const bubbleY = Math.max(120, Math.round((512 - bubbleHeight) / 2) + 20);
  const now = new Date();
  const timeLabel = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const tspans = lines
    .map((line, idx) => `<tspan x="64" y="${bubbleY + 46 + idx * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');

  const svg = `
    <svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
      <rect x="24" y="${bubbleY - 68}" width="464" height="${bubbleHeight + 104}" rx="32" fill="#1C1C1E"/>
      <text x="52" y="${bubbleY - 26}" font-family="-apple-system, Helvetica Neue, Arial, sans-serif" font-size="22" font-weight="600" fill="#8E8E93">${escapeXml(name.slice(0, 22))}</text>
      <text x="460" y="${bubbleY - 26}" text-anchor="end" font-family="-apple-system, Helvetica Neue, Arial, sans-serif" font-size="20" fill="#8E8E93">${timeLabel}</text>
      <rect x="44" y="${bubbleY}" width="424" height="${bubbleHeight}" rx="24" fill="#0A84FF"/>
      <text font-family="-apple-system, Helvetica Neue, Arial, sans-serif" font-size="26" font-weight="500" fill="#FFFFFF">${tspans}</text>
    </svg>
  `;

  const webpBuffer = await sharp(Buffer.from(svg))
    .resize(512, 512)
    .webp({ quality: 90 })
    .toBuffer();

  return addStickerExif(webpBuffer, packname, author);
}

/**
 * Menghapus trek audio dari video secara instan tanpa re-encode video (-an -c:v copy).
 */
export async function muteVideo(videoBuffer) {
  return withTempFiles('wa-mute', 'mp4', 'mp4', videoBuffer, async (inputPath, outputPath) => {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-an',
      '-c:v', 'copy',
      '-movflags', 'faststart',
      outputPath,
    ]);
    return fs.readFile(outputPath);
  });
}

/**
 * Mengompres foto menjadi JPEG ringan (maks. sisi 1280px, kualitas 60).
 */
export async function compressImage(imageBuffer) {
  return sharp(imageBuffer)
    .rotate()
    .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 60, mozjpeg: true })
    .toBuffer();
}

/**
 * Mengompres video menjadi MP4 ringan (maks. lebar 720px, CRF 30, audio AAC 64k).
 */
export async function compressVideo(videoBuffer) {
  return withTempFiles('wa-comp', 'mp4', 'mp4', videoBuffer, async (inputPath, outputPath) => {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', inputPath,
      '-vf', "scale='min(720,iw)':-2",
      '-c:v', 'libx264',
      '-crf', '30',
      '-preset', 'veryfast',
      '-c:a', 'aac',
      '-b:a', '64k',
      '-movflags', 'faststart',
      outputPath,
    ]);
    return fs.readFile(outputPath);
  });
}
