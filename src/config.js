try {
  process.loadEnvFile();
} catch {
  // File .env opsional
}

export const BOT_NAME = 'Bot Zhyusff';
export const OWNER_IG = '@yusup_007l';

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
export const STICKER_AUTHOR = 'IG: @yusup_007l';
export const MAX_STICKER_BYTES = 900_000;
export const MAX_SOUND_AUDIO_BYTES = 950_000;
