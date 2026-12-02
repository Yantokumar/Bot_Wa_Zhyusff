import { promises as fs } from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const AFK_FILE = path.join(DATA_DIR, 'afk.json');

let cache = null;
let writeQueue = Promise.resolve();

async function loadAll() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(AFK_FILE, 'utf8');
    cache = JSON.parse(raw);
  } catch {
    cache = {};
  }
  return cache;
}

function saveAll(data) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(AFK_FILE, JSON.stringify(data, null, 2), 'utf8');
  });
  return writeQueue;
}

export async function setAfk(userJid, reason = 'Tanpa alasan') {
  const all = await loadAll();
  const baseId = userJid.split(':')[0].split('@')[0];
  all[baseId] = {
    jid: userJid,
    reason,
    since: Date.now(),
  };
  await saveAll(all);
  return all[baseId];
}

export async function getAfk(userJid) {
  if (!userJid) return null;
  const all = await loadAll();
  const baseId = userJid.split(':')[0].split('@')[0];
  return all[baseId] || null;
}

export async function getAllAfk() {
  const all = await loadAll();
  return Object.values(all);
}

export async function clearAfk(userJid) {
  if (!userJid) return null;
  const all = await loadAll();
  const baseId = userJid.split(':')[0].split('@')[0];
  const existing = all[baseId];
  if (!existing) return null;
  delete all[baseId];
  await saveAll(all);
  return existing;
}

export function formatAfkDuration(sinceMs) {
  const totalSec = Math.max(1, Math.floor((Date.now() - sinceMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) return `${hrs}j ${mins}m ${secs}d`;
  if (mins > 0) return `${mins}m ${secs}d`;
  return `${secs}d`;
}
