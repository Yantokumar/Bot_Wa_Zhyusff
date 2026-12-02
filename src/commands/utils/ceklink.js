import { getQuotedText, reactMessage } from '../../utils/message.js';

const MAX_HOPS = 10;

function extractUrl(args, msg) {
  const raw = (args || '').trim() || getQuotedText(msg);
  if (!raw) return '';

  const match = raw.match(/https?:\/\/[^\s]+/i);
  if (match) return match[0];

  const firstToken = raw.split(/\s+/)[0];
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(firstToken)) {
    return `https://${firstToken}`;
  }
  return '';
}

function isPrivateOrLocalHost(hostname) {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(host) || /^10\./.test(host) || /^0\./.test(host) || /^192\.168\./.test(host)) {
    return true;
  }
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) {
    return true;
  }
  return false;
}

async function traceRedirects(startUrl) {
  const hops = [];
  let currentUrl = startUrl;
  let finalStatus = 0;

  for (let i = 0; i < MAX_HOPS; i++) {
    const parsed = new URL(currentUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Protokol URL tidak didukung.');
    }
    if (isPrivateOrLocalHost(parsed.hostname)) {
      throw new Error('Alamat lokal/privat tidak diizinkan.');
    }

    let res = await fetch(currentUrl, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 405 || res.status === 403) {
      res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(8000),
      });
    }

    finalStatus = res.status;
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      const nextUrl = new URL(location, currentUrl).toString();
      hops.push(currentUrl);
      currentUrl = nextUrl;
      continue;
    }

    break;
  }

  return { finalUrl: currentUrl, hops, finalStatus };
}

function getSecurityWarnings(finalUrl) {
  const warnings = [];
  try {
    const parsed = new URL(finalUrl);
    if (parsed.protocol === 'http:') {
      warnings.push('Menggunakan HTTP (tidak terenkripsi).');
    }
    if (parsed.hostname.includes('xn--')) {
      warnings.push('Domain memakai Punycode (waspada spoofing karakter).');
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(parsed.hostname)) {
      warnings.push('Mengarah langsung ke alamat IP, bukan domain resmi.');
    }
    if (parsed.username || parsed.password) {
      warnings.push('URL mengandung kredensial/@ yang sering dipakai untuk mengelabui domain.');
    }
  } catch {
    // Abaikan jika parsing gagal
  }
  return warnings;
}

export async function handleCekLink({ sock, remoteJid, msg, args }) {
  const url = extractUrl(args, msg);
  if (!url) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Masukkan link atau balas pesan berisi link.\nContoh: *.ceklink https://bit.ly/xxxx*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const { finalUrl, hops, finalStatus } = await traceRedirects(url);
    const parsedFinal = new URL(finalUrl);
    const warnings = getSecurityWarnings(finalUrl);

    const lines = [
      '🔎 *HASIL PELACAKAN LINK*',
      `• *Link Awal:* ${url}`,
      `• *Tujuan Akhir:* ${finalUrl}`,
      `• *Domain Akhir:* ${parsedFinal.hostname}`,
      `• *Status HTTP:* ${finalStatus || '-'} (${hops.length} redirect)`,
    ];

    if (warnings.length > 0) {
      lines.push('', '⚠️ *Peringatan Keamanan:*');
      for (const w of warnings) {
        lines.push(`- ${w}`);
      }
    } else {
      lines.push('', '✅ Tidak ditemukan indikasi spoofing URL dasar. Tetap berhati-hati sebelum memasukkan data pribadi.');
    }

    await sock.sendMessage(remoteJid, { text: lines.join('\n') }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal melacak link:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: `Gagal melacak link: ${err.message || 'URL tidak dapat diakses.'}` },
      { quoted: msg }
    );
  }
}
