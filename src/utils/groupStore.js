import { promises as fs } from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const GROUPS_FILE = path.join(DATA_DIR, 'groups.json');

const DEFAULT_GROUP_SETTINGS = {
  welcome: false,
  welcomeText: '',
  goodbye: false,
  goodbyeText: '',
  antilink: false,
  antitoxic: false,
  badwords: [],
  antispam: false,
  autoOpen: '',
  autoClose: '',
  warns: {},
};

let cache = null;
let writeQueue = Promise.resolve();

async function loadAll() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(GROUPS_FILE, 'utf8');
    cache = JSON.parse(raw);
  } catch {
    cache = {};
  }
  return cache;
}

function saveAll(data) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(GROUPS_FILE, JSON.stringify(data, null, 2), 'utf8');
  });
  return writeQueue;
}

function ensureGroup(all, groupJid) {
  if (!all[groupJid]) {
    all[groupJid] = { ...DEFAULT_GROUP_SETTINGS, badwords: [], warns: {} };
  }
  return all[groupJid];
}

export async function getGroupSettings(groupJid) {
  const all = await loadAll();
  return {
    ...DEFAULT_GROUP_SETTINGS,
    ...(all[groupJid] || {}),
    badwords: Array.isArray(all[groupJid]?.badwords) ? all[groupJid].badwords : [],
    warns: all[groupJid]?.warns || {},
  };
}

export async function getAllGroupSettings() {
  const all = await loadAll();
  return Object.entries(all);
}

export async function setGroupSetting(groupJid, key, value) {
  const all = await loadAll();
  const group = ensureGroup(all, groupJid);
  group[key] = value;
  await saveAll(all);
  return group;
}

export async function addBadWord(groupJid, word) {
  const normalized = word.trim().toLowerCase();
  const all = await loadAll();
  const group = ensureGroup(all, groupJid);
  if (!Array.isArray(group.badwords)) group.badwords = [];
  if (!group.badwords.includes(normalized)) {
    group.badwords.push(normalized);
    await saveAll(all);
    return { added: true, badwords: group.badwords };
  }
  return { added: false, badwords: group.badwords };
}

export async function removeBadWord(groupJid, word) {
  const normalized = word.trim().toLowerCase();
  const all = await loadAll();
  const group = ensureGroup(all, groupJid);
  if (!Array.isArray(group.badwords)) group.badwords = [];
  const idx = group.badwords.indexOf(normalized);
  if (idx !== -1) {
    group.badwords.splice(idx, 1);
    await saveAll(all);
    return { removed: true, badwords: group.badwords };
  }
  return { removed: false, badwords: group.badwords };
}

export async function addWarn(groupJid, userJid) {
  const all = await loadAll();
  const group = ensureGroup(all, groupJid);
  if (!group.warns) group.warns = {};
  const next = (group.warns[userJid] || 0) + 1;
  group.warns[userJid] = next;
  await saveAll(all);
  return next;
}

export async function resetWarn(groupJid, userJid) {
  const all = await loadAll();
  if (all[groupJid]?.warns && userJid in all[groupJid].warns) {
    delete all[groupJid].warns[userJid];
    await saveAll(all);
  }
}
