import { promises as fs } from 'node:fs';
import path from 'node:path';

const AUTH_DIR = path.resolve('auth_info');
const DATA_DIR = path.resolve('data');
const BACKUPS_DIR = path.resolve('backups');
const SESSION_LOG_FILE = path.join(DATA_DIR, 'session_events.log');
const MAX_BACKUPS = 5;
const MAX_LOG_LINES = 200;

function formatStamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

export async function isAuthHealthy(authDir = AUTH_DIR) {
  try {
    const raw = await fs.readFile(path.join(authDir, 'creds.json'), 'utf8');
    const creds = JSON.parse(raw);
    return Boolean(creds && typeof creds === 'object' && (creds.me?.id || creds.registered));
  } catch {
    return false;
  }
}

export async function logSessionEvent(message) {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const line = `[${new Date().toISOString()}] ${message}`;
    let lines = [];
    try {
      const existing = await fs.readFile(SESSION_LOG_FILE, 'utf8');
      lines = existing.split(/\r?\n/).filter(Boolean);
    } catch {
      // File log belum ada
    }
    lines.push(line);
    if (lines.length > MAX_LOG_LINES) {
      lines = lines.slice(-MAX_LOG_LINES);
    }
    await fs.writeFile(SESSION_LOG_FILE, `${lines.join('\n')}\n`, 'utf8');
  } catch {
    // Jangan gagalkan bot jika penulisan log bermasalah
  }
}

export async function readSessionEvents(limit = 15) {
  try {
    const raw = await fs.readFile(SESSION_LOG_FILE, 'utf8');
    const lines = raw.split(/\r?\n/).filter(Boolean);
    return lines.slice(-limit);
  } catch {
    return [];
  }
}

async function pruneOldBackups() {
  const entries = await fs.readdir(BACKUPS_DIR, { withFileTypes: true }).catch(() => []);
  const snapshots = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('snapshot-'))
    .map((e) => e.name)
    .sort()
    .reverse();

  for (const oldName of snapshots.slice(MAX_BACKUPS)) {
    await fs.rm(path.join(BACKUPS_DIR, oldName), { recursive: true, force: true });
  }
}

export async function createServerBackup({ reason = 'manual', includeAuth = true, includeData = true } = {}) {
  const name = `snapshot-${formatStamp()}`;
  const targetDir = path.join(BACKUPS_DIR, name);
  await fs.mkdir(targetDir, { recursive: true });

  let hasAuth = false;
  if (includeAuth && (await isAuthHealthy(AUTH_DIR))) {
    await fs.cp(AUTH_DIR, path.join(targetDir, 'auth_info'), { recursive: true });
    hasAuth = true;
  }

  let dataFiles = 0;
  if (includeData) {
    const dataTarget = path.join(targetDir, 'data');
    await fs.mkdir(dataTarget, { recursive: true });
    const entries = await fs.readdir(DATA_DIR).catch(() => []);
    for (const file of entries) {
      if (!file.endsWith('.json')) continue;
      await fs.copyFile(path.join(DATA_DIR, file), path.join(dataTarget, file));
      dataFiles += 1;
    }
  }

  const meta = {
    name,
    createdAt: new Date().toISOString(),
    reason,
    hasAuth,
    dataFiles,
  };
  await fs.writeFile(path.join(targetDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  await pruneOldBackups();
  return meta;
}

export async function listServerBackups() {
  const entries = await fs.readdir(BACKUPS_DIR, { withFileTypes: true }).catch(() => []);
  const dirs = entries
    .filter((e) => e.isDirectory() && e.name.startsWith('snapshot-'))
    .map((e) => e.name)
    .sort()
    .reverse();

  const list = [];
  for (const name of dirs) {
    const dir = path.join(BACKUPS_DIR, name);
    let meta = { name, createdAt: '-', reason: '-', hasAuth: false, dataFiles: 0 };
    try {
      const raw = await fs.readFile(path.join(dir, 'meta.json'), 'utf8');
      meta = { ...meta, ...JSON.parse(raw) };
    } catch {
      meta.hasAuth = await isAuthHealthy(path.join(dir, 'auth_info'));
    }
    list.push(meta);
  }
  return list;
}

export async function restoreServerBackup({ name = '', scope = 'auth' } = {}) {
  const backups = await listServerBackups();
  const chosen = name
    ? backups.find((b) => b.name === name)
    : backups.find((b) => scope !== 'auth' || b.hasAuth) || backups[0];

  if (!chosen) {
    throw new Error('Tidak ada snapshot backup yang tersedia.');
  }

  const snapshotDir = path.join(BACKUPS_DIR, chosen.name);
  let restoredAuth = false;
  let restoredData = 0;

  if (scope === 'auth' || scope === 'all') {
    const authBackup = path.join(snapshotDir, 'auth_info');
    if (await isAuthHealthy(authBackup)) {
      await fs.rm(AUTH_DIR, { recursive: true, force: true });
      await fs.cp(authBackup, AUTH_DIR, { recursive: true });
      restoredAuth = true;
    } else if (scope === 'auth') {
      throw new Error(`Snapshot ${chosen.name} tidak memiliki auth_info yang valid.`);
    }
  }

  if (scope === 'all' || scope === 'data') {
    const dataBackup = path.join(snapshotDir, 'data');
    const files = await fs.readdir(dataBackup).catch(() => []);
    await fs.mkdir(DATA_DIR, { recursive: true });
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      await fs.copyFile(path.join(dataBackup, file), path.join(DATA_DIR, file));
      restoredData += 1;
    }
  }

  return { name: chosen.name, restoredAuth, restoredData };
}

export function startBackupScheduler(intervalMs = 6 * 60 * 60_000) {
  const timer = setInterval(() => {
    createServerBackup({ reason: 'auto-6h' }).catch((err) => {
      console.error('Auto-backup gagal:', err?.message || err);
    });
  }, intervalMs);
  timer.unref?.();
  return timer;
}
