import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  CHANNEL_JID,
  CHANNEL_NAME,
  getDefaultStickerAuthor,
  normalizePhoneNumber,
  STICKER_PACK,
} from '../config.js';

const DATA_DIR = path.resolve('data');
const BOT_FILE = path.join(DATA_DIR, 'bot.json');

const DEFAULT_STATE = {
  mode: 'public', // 'public' | 'self'
  autoread: false,
  anticall: false,
  maintenance: false,
  maintenanceEta: '',
  prefix: '.',
  stickerPack: '',
  stickerAuthor: '',
  channelJid: '',
  channelName: '',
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
      autoread: Boolean(parsed.autoread),
      anticall: Boolean(parsed.anticall),
      maintenance: Boolean(parsed.maintenance),
      maintenanceEta: typeof parsed.maintenanceEta === 'string' ? parsed.maintenanceEta : '',
      prefix: typeof parsed.prefix === 'string' && parsed.prefix.length > 0 ? parsed.prefix : '.',
      stickerPack: typeof parsed.stickerPack === 'string' ? parsed.stickerPack : '',
      stickerAuthor: typeof parsed.stickerAuthor === 'string' ? parsed.stickerAuthor : '',
      channelJid: typeof parsed.channelJid === 'string' ? parsed.channelJid : '',
      channelName: typeof parsed.channelName === 'string' ? parsed.channelName : '',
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

export async function getAutoRead() {
  const state = await loadState();
  return Boolean(state.autoread);
}

export async function setAutoRead(enabled) {
  const state = await loadState();
  state.autoread = Boolean(enabled);
  await saveState(state);
  return state.autoread;
}

export async function getAntiCall() {
  const state = await loadState();
  return Boolean(state.anticall);
}

export async function setAntiCall(enabled) {
  const state = await loadState();
  state.anticall = Boolean(enabled);
  await saveState(state);
  return state.anticall;
}

export async function getMaintenance() {
  const state = await loadState();
  return {
    enabled: Boolean(state.maintenance),
    eta: state.maintenanceEta || '',
  };
}

export async function setMaintenance(enabled, eta = '') {
  const state = await loadState();
  state.maintenance = Boolean(enabled);
  state.maintenanceEta = enabled ? eta : '';
  await saveState(state);
  return getMaintenance();
}

export async function getPrefix() {
  const state = await loadState();
  return state.prefix || '.';
}

export async function setPrefix(prefix) {
  const state = await loadState();
  state.prefix = prefix;
  await saveState(state);
  return state.prefix;
}

export async function getStickerWatermark() {
  const state = await loadState();
  return {
    packname: state.stickerPack || STICKER_PACK,
    author: state.stickerAuthor || getDefaultStickerAuthor(),
  };
}

export async function setStickerWatermark(packname, author) {
  const state = await loadState();
  state.stickerPack = packname;
  state.stickerAuthor = author;
  await saveState(state);
  return getStickerWatermark();
}

export async function getChannelInfo() {
  const state = await loadState();
  return {
    jid: state.channelJid || CHANNEL_JID || '',
    name: state.channelName || CHANNEL_NAME || 'Ikuti Saluran Info Bot',
  };
}

export async function setChannelInfo(jid, name) {
  const state = await loadState();
  state.channelJid = jid;
  state.channelName = name;
  await saveState(state);
  return getChannelInfo();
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
