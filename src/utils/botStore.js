import { promises as fs } from 'node:fs';
import path from 'node:path';
import { normalizePhoneNumber } from '../config.js';

const DATA_DIR = path.resolve('data');
const BOT_FILE = path.join(DATA_DIR, 'bot.json');

const DEFAULT_STATE = {
  mode: 'public', // 'public' | 'self'
  banned: [],
};

let cache = null;
let writeQueue = Promise.resolve();

async function loadState() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(BOT_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = {
      mode: parsed.mode === 'self' ? 'self' : 'public',
      banned: Array.isArray(parsed.banned) ? parsed.banned : [],
    };
  } catch {
    cache = { ...DEFAULT_STATE, banned: [] };
  }
  return cache;
}

function saveState(state) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(BOT_FILE, JSON.stringify(state, null, 2), 'utf8');
  });
  return writeQueue;
}

export async function getBotMode() {
  const state = await loadState();
  return state.mode;
}

export async function setBotMode(mode) {
  const state = await loadState();
  state.mode = mode === 'self' ? 'self' : 'public';
  await saveState(state);
  return state.mode;
}

export async function getBannedUsers() {
  const state = await loadState();
  return [...state.banned];
}

export async function isUserBanned(senderJid, msg = null) {
  const state = await loadState();
  if (state.banned.length === 0) return false;
  const candidates = [
    senderJid,
    msg?.key?.participantAlt,
    msg?.key?.remoteJidAlt,
  ]
    .filter(Boolean)
    .map(normalizePhoneNumber)
    .filter(Boolean);

  return candidates.some((num) => state.banned.includes(num));
}

export async function banUser(targetJidOrNumber) {
  const num = normalizePhoneNumber(targetJidOrNumber);
  if (!num) return { added: false, number: '' };
  const state = await loadState();
  if (state.banned.includes(num)) {
    return { added: false, number: num };
  }
  state.banned.push(num);
  await saveState(state);
  return { added: true, number: num };
}

export async function unbanUser(targetJidOrNumber) {
  const num = normalizePhoneNumber(targetJidOrNumber);
  if (!num) return { removed: false, number: '' };
  const state = await loadState();
  const idx = state.banned.indexOf(num);
  if (idx === -1) {
    return { removed: false, number: num };
  }
  state.banned.splice(idx, 1);
  await saveState(state);
  return { removed: true, number: num };
}
