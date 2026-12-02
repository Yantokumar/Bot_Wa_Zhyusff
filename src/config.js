try {
  process.loadEnvFile();
} catch {
  // File .env opsional
}

export const BOT_NAME = 'Bot Zhyusff';
export const CHANNEL_JID = (process.env.CHANNEL_JID || '').trim();
export const CHANNEL_URL = (process.env.CHANNEL_URL || 'https://whatsapp.com/channel/0029Vb9FAIVDOQIa5w3q1Q0k').trim();
export const CHANNEL_NAME = (process.env.CHANNEL_NAME || 'Ikuti Saluran Info Bot').trim();

export function normalizePhoneNumber(raw = '') {
  const digits = String(raw).split(':')[0].split('@')[0].replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

export const OWNER_NUMBER = normalizePhoneNumber(process.env.OWNER_NUMBER || '081366404212');

export function isOwner(senderJid, msg = null) {
  if (!OWNER_NUMBER) return false;
  const candidates = [
    senderJid,
    msg?.key?.participantAlt,
    msg?.key?.remoteJidAlt,
  ].filter(Boolean);
  return candidates.some((jid) => normalizePhoneNumber(jid) === OWNER_NUMBER);
}

export const STICKER_PACK = 'Bot Zhyusff';

export function getDefaultStickerAuthor(date = new Date()) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `Dibuat: ${dd}/${mm}/${yyyy} ${hh}:${min}`;
}
export const MAX_STICKER_BYTES = 900_000;
export const MAX_SOUND_AUDIO_BYTES = 950_000;
