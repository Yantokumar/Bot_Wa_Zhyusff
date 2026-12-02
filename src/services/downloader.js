import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import ytdl from 'yt-dlp-exec';

const execFileAsync = promisify(execFile);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);

async function fetchBuffer(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat mengunduh media`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Mengambil slide foto (atau video) TikTok via API publik TikWM.
 * Mengembalikan null jika bukan slide foto atau API gagal agar lanjut ke yt-dlp.
 */
async function tryDownloadTikTokSlides(url) {
  if (!/tiktok\.com|vt\.tiktok\.com|vm\.tiktok\.com/i.test(url)) {
    return null;
  }
  try {
    const res = await fetch(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const images = json?.data?.images;
    if (!Array.isArray(images) || images.length === 0) {
      return null;
    }
    const items = await Promise.all(
      images.slice(0, 15).map(async (imgUrl) => ({
        kind: 'image',
        buffer: await fetchBuffer(imgUrl),
        ext: 'jpg',
      }))
    );
    return { items };
  } catch {
    return null;
  }
}

/**
 * Fallback untuk postingan foto / carousel Instagram publik melalui halaman embed.
 */
async function tryDownloadInstagramImages(url) {
  const match = url.match(/instagram\.com\/(?:p|reel|tv)\/([A-Za-z0-9_-]+)/i);
  if (!match) return null;
  const shortcode = match[1];
  try {
    const embedUrl = `https://www.instagram.com/p/${shortcode}/embed/captioned/`;
    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    const urls = new Set();
    const displayRegex = /"display_url":"(https:[^"]+)"/g;
    for (const m of html.matchAll(displayRegex)) {
      urls.add(m[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/'));
    }

    if (urls.size === 0) {
      const imgRegex = /<img[^>]+class="EmbeddedMediaImage"[^>]+src="([^"]+)"/gi;
      for (const m of html.matchAll(imgRegex)) {
        urls.add(m[1].replace(/&amp;/g, '&'));
      }
    }

    if (urls.size === 0) return null;
    const items = await Promise.all(
      [...urls].slice(0, 15).map(async (imgUrl) => ({
        kind: 'image',
        buffer: await fetchBuffer(imgUrl),
        ext: 'jpg',
      }))
    );
    return { items };
  } catch {
    return null;
  }
}

/**
 * Mengunduh video, audio, atau slide/carousel foto dari TikTok, Instagram, atau YouTube.
 * Mengembalikan { items: [{ kind: 'video' | 'image' | 'audio', buffer, ext }] }.
 */
export async function downloadMedia(url, { audioOnly = false } = {}) {
  if (!audioOnly) {
    const ttSlides = await tryDownloadTikTokSlides(url);
    if (ttSlides) return ttSlides;
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = path.join(os.tmpdir(), `wa-dl-${id}`);
  await fs.mkdir(tmpDir, { recursive: true });

  const isInstagram = /instagram\.com/i.test(url);
  const outTemplate = isInstagram
    ? path.join(tmpDir, 'media-%(autonumber)s.%(ext)s')
    : path.join(tmpDir, 'media.%(ext)s');

  try {
    const flags = {
      output: outTemplate,
      noPlaylist: !isInstagram,
      maxFilesize: '50M',
      ffmpegLocation: ffmpegPath,
      noWarnings: true,
      quiet: true,
    };

    if (audioOnly) {
      flags.extractAudio = true;
      flags.audioFormat = 'mp3';
      flags.audioQuality = '128K';
    } else {
      flags.format = 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b';
      flags.mergeOutputFormat = 'mp4';
    }

    try {
      await ytdl(url, flags);
    } catch (ytErr) {
      if (!audioOnly && isInstagram) {
        const igImages = await tryDownloadInstagramImages(url);
        if (igImages) return igImages;
      }
      throw ytErr;
    }

    const files = (await fs.readdir(tmpDir)).sort();
    if (files.length === 0) {
      if (!audioOnly && isInstagram) {
        const igImages = await tryDownloadInstagramImages(url);
        if (igImages) return igImages;
      }
      throw new Error('File hasil unduhan tidak ditemukan.');
    }

    const items = [];
    for (const file of files.slice(0, 15)) {
      const filePath = path.join(tmpDir, file);
      const ext = path.extname(file).slice(1).toLowerCase();

      if (audioOnly) {
        items.push({ kind: 'audio', buffer: await fs.readFile(filePath), ext });
        continue;
      }

      if (IMAGE_EXTS.has(ext)) {
        items.push({ kind: 'image', buffer: await fs.readFile(filePath), ext });
        continue;
      }

      if (ext !== 'mp4') {
        const mp4Path = path.join(tmpDir, `converted-${items.length}.mp4`);
        await execFileAsync(ffmpegPath, ['-y', '-i', filePath, '-c:v', 'libx264', '-c:a', 'aac', mp4Path]);
        items.push({ kind: 'video', buffer: await fs.readFile(mp4Path), ext: 'mp4' });
      } else {
        items.push({ kind: 'video', buffer: await fs.readFile(filePath), ext: 'mp4' });
      }
    }

    return { items };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}
