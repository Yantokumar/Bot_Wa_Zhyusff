import { ANIMALS, ANIMAL_MAP } from '../../utils/owoStore.js';

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseBet(raw, maxCoins) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'all') return Math.min(maxCoins, 50_000);
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) return 0;
  return n;
}

export function findAnimalByQuery(query) {
  const q = String(query || '').trim().toLowerCase();
  return ANIMAL_MAP[q] || ANIMALS.find((a) => a.name.toLowerCase() === q) || null;
}

export function getTopTeam(profile) {
  const owned = Object.entries(profile.zoo || {})
    .filter(([, qty]) => qty > 0)
    .map(([id]) => ANIMAL_MAP[id])
    .filter(Boolean)
    .sort((a, b) => b.power - a.power);
  const team = owned.slice(0, 3);
  const pet = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
  const petBonus = pet ? Math.max(2, Math.round(pet.power * 0.15)) : 0;
  const rawPower = team.reduce((s, a) => s + a.power, 0) + profile.level * 10 + petBonus;
  const elixirActive = (profile.elixirUntil || 0) > Date.now();
  const basePower = elixirActive ? Math.round(rawPower * 1.2) : rawPower;
  return { team, basePower, pet, elixirActive };
}
