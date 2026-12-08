import { promises as fs } from 'node:fs';
import path from 'node:path';

let bannerCache = null;

async function getKaguyaBanner() {
  if (bannerCache) return bannerCache;
  try {
    bannerCache = await fs.readFile(path.resolve('assets', 'KaguyA.jpg'));
  } catch {
    bannerCache = null;
  }
  return bannerCache;
}

export async function sendMenuWithBanner(sock, remoteJid, msg, caption) {
  const banner = await getKaguyaBanner();
  const payload = banner ? { image: banner, caption } : { text: caption };
  await sock.sendMessage(remoteJid, payload, { quoted: msg });
}

/**
 * Membuka pembungkus pesan (ephemeral / viewOnce) agar tipe media terbaca langsung.
 */
export function unwrapMessage(message) {
  let current = message;
  while (current) {
    if (current.ephemeralMessage?.message) {
      current = current.ephemeralMessage.message;
    } else if (current.viewOnceMessage?.message) {
      current = current.viewOnceMessage.message;
    } else if (current.viewOnceMessageV2?.message) {
      current = current.viewOnceMessageV2.message;
    } else if (current.viewOnceMessageV2Extension?.message) {
      current = current.viewOnceMessageV2Extension.message;
    } else {
      break;
    }
  }
  return current;
}

export function getCommandText(msg) {
  const m = unwrapMessage(msg.message);
  if (!m) return '';
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    ''
  ).trim();
}

/**
 * Mengambil target pesan media dari pesan langsung atau pesan yang di-reply.
 */
export function getTargetMedia(msg) {
  const m = unwrapMessage(msg.message);
  if (!m) return null;

  if (m.imageMessage || m.videoMessage || m.audioMessage || m.stickerMessage) {
    return {
      content: m,
      rawMessage: msg,
    };
  }

  const contextInfo = m.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(contextInfo?.quotedMessage);
  if (quoted && (quoted.imageMessage || quoted.videoMessage || quoted.audioMessage || quoted.stickerMessage)) {
    return {
      content: quoted,
      rawMessage: {
        key: {
          remoteJid: msg.key.remoteJid,
          id: contextInfo.stanzaId,
          participant: contextInfo.participant,
        },
        message: quoted,
      },
    };
  }

  return null;
}

export function getQuotedText(msg) {
  const m = unwrapMessage(msg.message);
  const ctx = m?.extendedTextMessage?.contextInfo;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (!quoted) return '';
  return (
    quoted.conversation ||
    quoted.extendedTextMessage?.text ||
    quoted.imageMessage?.caption ||
    quoted.videoMessage?.caption ||
    ''
  ).trim();
}

export function formatUptime(seconds) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  return `${hrs}j ${mins}m ${secs}d`;
}

/**
 * Mengirim reaksi emoji ke pesan target tanpa melempar error jika gagal.
 */
export async function reactMessage(sock, remoteJid, msg, emoji) {
  if (!msg?.key) return;
  try {
    await sock.sendMessage(remoteJid, {
      react: { text: emoji, key: msg.key },
    });
  } catch {
    // Abaikan error reaksi agar tidak mengganggu alur perintah utama
  }
}
