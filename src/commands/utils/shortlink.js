import { getQuotedText, reactMessage } from '../../utils/message.js';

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

async function shortenUrl(longUrl) {
  try {
    const res = await fetch(
      `https://is.gd/create.php?format=simple&url=${encodeURIComponent(longUrl)}`,
      { signal: AbortSignal.timeout(8000) }
    );
    const text = (await res.text()).trim();
    if (res.ok && /^https?:\/\//i.test(text)) {
      return text;
    }
  } catch {
    // Fallback ke tinyurl
  }

  const tinyRes = await fetch(
    `https://tinyurl.com/api-create.php?url=${encodeURIComponent(longUrl)}`,
    { signal: AbortSignal.timeout(8000) }
  );
  const tinyText = (await tinyRes.text()).trim();
  if (!tinyRes.ok || !/^https?:\/\//i.test(tinyText)) {
    throw new Error('Gagal memendekkan URL.');
  }
  return tinyText;
}

export async function handleShortlink({ sock, remoteJid, msg, args }) {
  const url = extractUrl(args, msg);
  if (!url) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Masukkan link yang ingin dipendekkan.\nContoh: *.shortlink https://contoh.com/artikel-panjang*' },
      { quoted: msg }
    );
    return;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const short = await shortenUrl(url);
    await sock.sendMessage(remoteJid, { text: `🔗 *Shortlink:*\n${short}` }, { quoted: msg });
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal membuat shortlink:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: '❌ *GAGAL MEMENDEKKAN LINK*\nPastikan URL diawali `http://` atau `https://` dan bisa diakses publik.' },
      { quoted: msg }
    );
  }
}
