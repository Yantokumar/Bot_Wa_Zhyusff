import { promises as fs } from 'node:fs';
import path from 'node:path';
import { normalizePhoneNumber } from '../config.js';

const DATA_DIR = path.resolve('data');
const MENFESS_FILE = path.join(DATA_DIR, 'menfess.json');

let cache = null;
let writeQueue = Promise.resolve();

async function loadData() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(MENFESS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = {
      sessions: parsed.sessions || {},
      latestByUser: parsed.latestByUser || {},
    };
  } catch {
    cache = { sessions: {}, latestByUser: {} };
  }
  return cache;
}

function saveData(data) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(MENFESS_FILE, JSON.stringify(data, null, 2), 'utf8');
  });
  return writeQueue;
}

export async function saveMenfessSession(msgId, fromJid, toJid) {
  if (!msgId) return;
  const data = await loadData();
  data.sessions[msgId] = {
    fromJid,
    toJid,
    createdAt: Date.now(),
  };
  const toBase = normalizePhoneNumber(toJid);
  if (toBase) {
    data.latestByUser[toBase] = msgId;
  }

  // Batasi jumlah sesi tersimpan agar file tetap ringan
  const keys = Object.keys(data.sessions);
  if (keys.length > 500) {
    for (const oldKey of keys.slice(0, keys.length - 500)) {
      delete data.sessions[oldKey];
    }
  }

  await saveData(data);
}

export async function findMenfessSessionById(quotedMsgId) {
  if (!quotedMsgId) return null;
  const data = await loadData();
  const session = data.sessions[quotedMsgId];
  return session ? { id: quotedMsgId, ...session } : null;
}

export async function findMenfessSession(userJid, quotedMsgId = '') {
  const data = await loadData();
  if (quotedMsgId && data.sessions[quotedMsgId]) {
    return { id: quotedMsgId, ...data.sessions[quotedMsgId] };
  }
  const userBase = normalizePhoneNumber(userJid);
  const latestId = userBase ? data.latestByUser[userBase] : '';
  if (latestId && data.sessions[latestId]) {
    return { id: latestId, ...data.sessions[latestId] };
  }
  return null;
}

export async function clearUserMenfess(userJid, quotedMsgId = '') {
  const data = await loadData();
  const userBase = normalizePhoneNumber(userJid);
  let removed = false;

  if (quotedMsgId && data.sessions[quotedMsgId]) {
    delete data.sessions[quotedMsgId];
    removed = true;
  }
  if (userBase && data.latestByUser[userBase]) {
    const latestId = data.latestByUser[userBase];
    delete data.sessions[latestId];
    delete data.latestByUser[userBase];
    removed = true;
  }

  if (removed) {
    await saveData(data);
  }
  return removed;
}
