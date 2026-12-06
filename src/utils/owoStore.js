import { promises as fs } from 'node:fs';
import path from 'node:path';
import { normalizePhoneNumber } from '../config.js';

const DATA_DIR = path.resolve('data');
const OWO_FILE = path.join(DATA_DIR, 'owo.json');

export const ANIMALS = [
  // Common (55%)
  { id: 'ayam', name: 'Ayam', emoji: '🐔', rarity: 'Common', price: 25, power: 5, xp: 10, weight: 20 },
  { id: 'kucing', name: 'Kucing', emoji: '🐱', rarity: 'Common', price: 30, power: 6, xp: 12, weight: 20 },
  { id: 'kelinci', name: 'Kelinci', emoji: '🐰', rarity: 'Common', price: 35, power: 7, xp: 14, weight: 15 },
  // Uncommon (25%)
  { id: 'rubah', name: 'Rubah', emoji: '🦊', rarity: 'Uncommon', price: 80, power: 15, xp: 25, weight: 13 },
  { id: 'serigala', name: 'Serigala', emoji: '🐺', rarity: 'Uncommon', price: 100, power: 18, xp: 30, weight: 12 },
  // Rare (12%)
  { id: 'panda', name: 'Panda', emoji: '🐼', rarity: 'Rare', price: 250, power: 35, xp: 60, weight: 6 },
  { id: 'elang', name: 'Elang', emoji: '🦅', rarity: 'Rare', price: 280, power: 38, xp: 65, weight: 6 },
  // Epic (5%)
  { id: 'singa', name: 'Singa', emoji: '🦁', rarity: 'Epic', price: 650, power: 75, xp: 120, weight: 3 },
  { id: 'hiu', name: 'Hiu', emoji: '🦈', rarity: 'Epic', price: 700, power: 80, xp: 130, weight: 2 },
  // Mythic (2.5%)
  { id: 'unicorn', name: 'Unicorn', emoji: '🦄', rarity: 'Mythic', price: 1800, power: 160, xp: 300, weight: 2 },
  // Legendary (0.5%)
  { id: 'naga', name: 'Naga', emoji: '🐉', rarity: 'Legendary', price: 5000, power: 350, xp: 750, weight: 1 },
];

export const ANIMAL_MAP = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));
const TOTAL_WEIGHT = ANIMALS.reduce((sum, a) => sum + a.weight, 0);

export function rollAnimal() {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const animal of ANIMALS) {
    r -= animal.weight;
    if (r <= 0) return animal;
  }
  return ANIMALS[0];
}

let cache = null;
let writeQueue = Promise.resolve();

async function loadAll() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(OWO_FILE, 'utf8');
    cache = JSON.parse(raw);
  } catch {
    cache = {};
  }
  return cache;
}

function saveAll(data) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(OWO_FILE, JSON.stringify(data, null, 2), 'utf8');
  });
  return writeQueue;
}

export function getOwoUserKey(senderJid, msg = null) {
  return (
    normalizePhoneNumber(msg?.key?.participantAlt || msg?.key?.remoteJidAlt || senderJid) ||
    String(senderJid || '').split('@')[0]
  );
}

export async function getOwoProfile(userKey, name = '') {
  const all = await loadAll();
  if (!all[userKey]) {
    all[userKey] = {
      name: name || userKey,
      coins: 500,
      xp: 0,
      level: 1,
      streak: 0,
      lastDaily: '',
      lastHunt: 0,
      lastBattle: 0,
      zoo: {},
    };
    await saveAll(all);
  } else if (name && all[userKey].name !== name) {
    all[userKey].name = name;
  }
  return all[userKey];
}

export async function updateOwoProfile(userKey, updater) {
  const all = await loadAll();
  const profile = await getOwoProfile(userKey);
  await updater(profile);
  // Naik level tiap 100 * level XP
  while (profile.xp >= profile.level * 100) {
    profile.xp -= profile.level * 100;
    profile.level += 1;
  }
  all[userKey] = profile;
  await saveAll(all);
  return profile;
}

export async function getTopOwoProfiles(limit = 10) {
  const all = await loadAll();
  return Object.entries(all)
    .map(([key, p]) => ({ key, ...p }))
    .sort((a, b) => b.coins - a.coins || b.level - a.level)
    .slice(0, limit);
}
