import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import ytdl from 'yt-dlp-exec';

const execFileAsync = promisify(execFile);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp']);
const PINTEREST_HOST_RE = /(?:^|\.)pinterest\.[a-z.]+$|pin\.it$|i\.pinimg\.com$|v\d*\.pinimg\.com$/i;

function isPinterestUrl(url) {
  try {
    const parsed = new URL(url);
    return PINTEREST_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

async function fetchBuffer(url, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      ...extraHeaders,
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat mengunduh media`);
  }
  return Buffer.from(await res.arrayBuffer());
}

const PIN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
};

const PIN_MEDIA_HEADERS = {
  Referer: 'https://www.pinterest.com/',
};

function toCanonicalPinUrl(rawUrl) {
  const match = String(rawUrl || '').match(/\/pin\/(?:[^/?#]+--)?(\d+)/i);
  return match ? `https://www.pinterest.com/pin/${match[1]}/` : rawUrl;
}

async function convertGifBufferToMp4(gifBuffer) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = path.join(os.tmpdir(), `wa-pin-gif-${id}`);
  await fs.mkdir(tmpDir, { recursive: true });
  const inPath = path.join(tmpDir, 'input.gif');
  const outPath = path.join(tmpDir, 'output.mp4');
  try {
    await fs.writeFile(inPath, gifBuffer);
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', inPath,
      '-movflags', 'faststart',
      '-pix_fmt', 'yuv420p',
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-an',
      outPath,
    ]);
    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function unescapePinterestText(raw) {
  return String(raw || '')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&');
}

async function downloadHlsToMp4(m3u8Url) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = path.join(os.tmpdir(), `wa-pin-hls-${id}`);
  await fs.mkdir(tmpDir, { recursive: true });
  const outPath = path.join(tmpDir, 'output.mp4');
  try {
    await execFileAsync(ffmpegPath, [
      '-y',
      '-i', m3u8Url,
      '-c', 'copy',
      '-bsf:a', 'aac_adtstoasc',
      '-movflags', 'faststart',
      outPath,
    ], { timeout: 90_000 });
    return await fs.readFile(outPath);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

function isLikelyPinterestVideoHtml(html) {
  return /"@type"\s*:\s*"VideoObject"/i.test(html)
    || /"is_video"\s*:\s*true/i.test(html)
    || /v\d*\.pinimg\.com\/videos\//i.test(html)
    || /property=["']og:video/i.test(html)
    || /content=["']video(?:\.[^"']*)?["'][^>]+property=["']og:type["']/i.test(html)
    || /property=["']og:type["'][^>]+content=["']video/i.test(html);
}

function extractLdJsonMedia(html) {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  let imageCandidate = null;

  for (const match of blocks) {
    try {
      const data = JSON.parse(match[1]);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        const videoUrl = item?.contentUrl || item?.video?.contentUrl || '';
        if (typeof videoUrl === 'string' && /\.mp4(?:\?|$)/i.test(videoUrl)) {
          return { kind: 'video', url: unescapePinterestText(videoUrl) };
        }
        if (typeof videoUrl === 'string' && /\.m3u8(?:\?|$)/i.test(videoUrl)) {
          return { kind: 'hls', url: unescapePinterestText(videoUrl) };
        }
        const imgRaw = typeof item?.image === 'string'
          ? item.image
          : Array.isArray(item?.image)
            ? item.image[0]
            : item?.image?.url;
        if (typeof imgRaw === 'string' && /^https?:\/\//i.test(imgRaw)) {
          const cleanImg = unescapePinterestText(imgRaw);
          if (/\.gif(?:\?|$)/i.test(cleanImg)) {
            return { kind: 'gif', url: cleanImg };
          }
          if (!imageCandidate) imageCandidate = { kind: 'image', url: cleanImg };
        }
      }
    } catch {
      // Abaikan JSON-LD yang tidak valid
    }
  }
  return imageCandidate;
}

function extractMetaContent(html, property) {
  const re1 = new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, 'i');
  const raw = html.match(re1)?.[1] || html.match(re2)?.[1] || '';
  return raw ? unescapePinterestText(raw) : '';
}

function pickPinterestMediaFromHtml(html) {
  const ldMedia = extractLdJsonMedia(html);
  if (ldMedia?.kind === 'video' || ldMedia?.kind === 'gif') {
    return ldMedia;
  }

  const ogVideo = extractMetaContent(html, 'og:video:secure_url') || extractMetaContent(html, 'og:video');
  if (ogVideo && /\.mp4(?:\?|$)/i.test(ogVideo)) {
    return { kind: 'video', url: ogVideo };
  }

  const text = unescapePinterestText(html);
  const mp4Matches = [...text.matchAll(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\\\s<>]+?\.mp4(?:\?[^"'\\\s<>]*)?/gi)]
    .map((m) => m[0]);
  if (mp4Matches.length > 0) {
    const preferred = mp4Matches.find((u) => /720|1080|originals|expMp4/i.test(u)) || mp4Matches[0];
    return { kind: 'video', url: preferred };
  }

  if (ldMedia?.kind === 'hls') {
    return ldMedia;
  }
  if (ogVideo && /\.m3u8(?:\?|$)/i.test(ogVideo)) {
    return { kind: 'hls', url: ogVideo };
  }

  const m3u8Matches = [...text.matchAll(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\\\s<>]+?\.m3u8(?:\?[^"'\\\s<>]*)?/gi)]
    .map((m) => m[0]);
  if (m3u8Matches.length > 0) {
    const preferred = m3u8Matches.find((u) => /720p|1080p|v4|hls/i.test(u)) || m3u8Matches[0];
    return { kind: 'hls', url: preferred };
  }

  // Jika pin terindikasi video tetapi URL video tidak berhasil diekstrak,
  // kembalikan null agar fallback ke yt-dlp dan tidak mengirim thumbnail sebagai foto.
  if (isLikelyPinterestVideoHtml(text)) {
    return null;
  }

  const ogImage = extractMetaContent(html, 'og:image');
  if (ogImage && /^https?:\/\//i.test(ogImage) && /\.gif(?:\?|$)/i.test(ogImage)) {
    return { kind: 'gif', url: ogImage };
  }

  if (ldMedia?.kind === 'image') {
    return ldMedia;
  }

  if (ogImage && /^https?:\/\//i.test(ogImage)) {
    return { kind: 'image', url: ogImage };
  }

  const gifMatches = [...text.matchAll(/https:\/\/i\.pinimg\.com\/[^"'\\\s<>]+?\.gif(?:\?[^"'\\\s<>]*)?/gi)]
    .map((m) => m[0]);
  if (gifMatches.length > 0) {
    const originalGif = gifMatches.find((u) => u.includes('/originals/')) || gifMatches[0];
    return { kind: 'gif', url: originalGif };
  }

  const fallbackImg = text.match(/https:\/\/i\.pinimg\.com\/\d+x\/[^"'\\\s<>]+?\.(?:jpg|jpeg|png|webp)/i)?.[0];
  if (fallbackImg) {
    return { kind: 'image', url: fallbackImg };
  }

  return null;
}

/**
 * Mengunduh foto, GIF, atau video dari Pinterest (termasuk shortlink pin.it).
 * Mengembalikan null jika bukan URL Pinterest atau gagal diekstrak agar bisa lanjut ke yt-dlp.
 */
async function tryDownloadPinterest(url) {
  if (!isPinterestUrl(url)) return null;

  try {
    const parsed = new URL(url);
    if (/^i\.pinimg\.com$/i.test(parsed.hostname)) {
      const ext = path.extname(parsed.pathname).slice(1).toLowerCase();
      const buf = await fetchBuffer(url);
      if (ext === 'gif') {
        const mp4 = await convertGifBufferToMp4(buf);
        return { items: [{ kind: 'gif', buffer: mp4, ext: 'mp4' }] };
      }
      return { items: [{ kind: 'image', buffer: buf, ext: ext || 'jpg' }] };
    }
    if (/^v\d*\.pinimg\.com$/i.test(parsed.hostname)) {
      return { items: [{ kind: 'video', buffer: await fetchBuffer(url), ext: 'mp4' }] };
    }

    const res = await fetch(url, { redirect: 'follow', headers: PIN_HEADERS });
    if (!res.ok) {
      console.warn(`[pinterest] HTTP ${res.status} saat membuka ${url}`);
      return null;
    }
    let html = await res.text();
    let picked = pickPinterestMediaFromHtml(html);

    if (!picked) {
      const canonicalUrl = toCanonicalPinUrl(res.url);
      if (canonicalUrl !== res.url) {
        const retryRes = await fetch(canonicalUrl, { redirect: 'follow', headers: PIN_HEADERS });
        if (retryRes.ok) {
          html = await retryRes.text();
          picked = pickPinterestMediaFromHtml(html);
        }
      }
    }

    if (!picked) {
      console.warn(`[pinterest] Media tidak ditemukan di HTML untuk ${res.url}`);
      return null;
    }

    if (picked.kind === 'video') {
      return { items: [{ kind: 'video', buffer: await fetchBuffer(picked.url, PIN_MEDIA_HEADERS), ext: 'mp4' }] };
    }

    if (picked.kind === 'hls') {
      const mp4Buf = await downloadHlsToMp4(picked.url);
      return { items: [{ kind: 'video', buffer: mp4Buf, ext: 'mp4' }] };
    }

    if (picked.kind === 'gif') {
      const gifBuf = await fetchBuffer(picked.url, PIN_MEDIA_HEADERS);
      try {
        const mp4Buf = await convertGifBufferToMp4(gifBuf);
        return { items: [{ kind: 'gif', buffer: mp4Buf, ext: 'mp4' }] };
      } catch {
        return { items: [{ kind: 'image', buffer: gifBuf, ext: 'gif' }] };
      }
    }

    let imageUrl = picked.url;
    let buffer;
    if (/\/(?:236|474|564|736)x\//.test(imageUrl)) {
      const upgraded = imageUrl.replace(/\/(?:236|474|564|736)x\//, '/originals/');
      try {
        buffer = await fetchBuffer(upgraded, PIN_MEDIA_HEADERS);
        imageUrl = upgraded;
      } catch {
        buffer = await fetchBuffer(imageUrl, PIN_MEDIA_HEADERS);
      }
    } else {
      buffer = await fetchBuffer(imageUrl, PIN_MEDIA_HEADERS);
    }
    const ext = path.extname(new URL(imageUrl).pathname).slice(1).toLowerCase() || 'jpg';
    return { items: [{ kind: 'image', buffer, ext }] };
  } catch (err) {
    console.warn(`[pinterest] Gagal ekstrak ${url}:`, err?.message || err);
    return null;
  }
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

    const pinMedia = await tryDownloadPinterest(url);
    if (pinMedia) return pinMedia;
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
      ...(isInstagram ? {} : { noPlaylist: true }),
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
