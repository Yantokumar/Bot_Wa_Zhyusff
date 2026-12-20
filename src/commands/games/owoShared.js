import { isOwner } from '../../config.js';
import { ANIMALS, ANIMAL_MAP, getPetBuff } from '../../utils/owoStore.js';

export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatCoins(n = 0) {
  return `${Number(n || 0).toLocaleString('id-ID')} 🪙`;
}

export function progressBar(current, max, width = 8) {
  const safeMax = Math.max(1, Number(max) || 1);
  const ratio = Math.max(0, Math.min(1, Number(current || 0) / safeMax));
  const filled = Math.round(ratio * width);
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}]`;
}

export function formatCooldown(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0 && secs > 0) return `${mins} menit ${secs} detik`;
  if (mins > 0) return `${mins} menit`;
  return `${secs} detik`;
}

const RARITY_BADGES = {
  Common: '⚪ Common',
  Uncommon: '🟢 Uncommon',
  Rare: '🔵 Rare',
  Epic: '🟣 Epic',
  Mythic: '🟡 Mythic',
  Legendary: '🔴 Legendary',
  Secret: '🔘 Secret',
};

export function rarityBadge(rarity) {
  return RARITY_BADGES[rarity] || rarity;
}

export function getRemainingBuffs(profile, now = Date.now()) {
  const buffs = [];
  if ((profile.vipUntil || 0) > now) buffs.push(`💎 VIP (${formatCooldown(profile.vipUntil - now)})`);
  if ((profile.insuranceUntil || 0) > now) buffs.push(`🏦 Asuransi (${formatCooldown(profile.insuranceUntil - now)})`);
  if ((profile.vaultLevel || 0) > 0) buffs.push(`🔐 Brankas Lv.${profile.vaultLevel}`);
  if ((profile.items?.shield || 0) > 0) buffs.push(`🛡️ Shield ×${profile.items.shield}`);
  if ((profile.charmUntil || 0) > now) buffs.push(`🍀 Lucky (${formatCooldown(profile.charmUntil - now)})`);
  if ((profile.energyUntil || 0) > now) buffs.push(`⚡ Energy (${formatCooldown(profile.energyUntil - now)})`);
  if ((profile.xpBoostUntil || 0) > now) buffs.push(`✨ 2×XP (${formatCooldown(profile.xpBoostUntil - now)})`);
  if ((profile.elixirUntil || 0) > now) buffs.push(`🧪 Elixir (${formatCooldown(profile.elixirUntil - now)})`);
  if ((profile.ownerLuckUntil || 0) > now) buffs.push(`🌟 Hoki Owner (${formatCooldown(profile.ownerLuckUntil - now)})`);
  return buffs;
}

export function reply(sock, remoteJid, msg, text, extra = {}) {
  return sock.sendMessage(remoteJid, { text, ...extra }, { quoted: msg });
}

export function pruneExpiredMap(map, isExpired, maxSize = 200) {
  if (map.size <= maxSize) return 0;
  let removed = 0;
  for (const [k, v] of map) {
    if (isExpired(v)) {
      map.delete(k);
      removed += 1;
    }
  }
  return removed;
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

export const GAME_GROUP_INVITE_CODE = 'HHJI0RSHiNrF8Joi0dkfzw';
export const GAME_GROUP_URL = `https://chat.whatsapp.com/${GAME_GROUP_INVITE_CODE}`;
let cachedGameGroupJid = '';

async function resolveAllowedGameGroupJid(sock, remoteJid) {
  if (cachedGameGroupJid) return cachedGameGroupJid;
  try {
    const info = await sock?.groupGetInviteInfo?.(GAME_GROUP_INVITE_CODE);
    if (info?.id) {
      cachedGameGroupJid = info.id;
      return cachedGameGroupJid;
    }
  } catch {
    // Abaikan jika gagal mengambil info invite grup
  }
  if (remoteJid?.endsWith('@g.us') && sock?.groupInviteCode) {
    try {
      const code = await sock.groupInviteCode(remoteJid);
      if (code === GAME_GROUP_INVITE_CODE) {
        cachedGameGroupJid = remoteJid;
        return cachedGameGroupJid;
      }
    } catch {
      // Abaikan jika bot bukan admin atau gagal cek kode invite
    }
  }
  return '';
}

export async function ensureAllowedGameGroup(sock, remoteJid, msg, senderJid = '') {
  if (isOwner(senderJid || msg?.key?.participant || remoteJid, msg)) {
    return true;
  }
  if (remoteJid?.endsWith('@g.us')) {
    const allowedJid = await resolveAllowedGameGroupJid(sock, remoteJid);
    if (allowedJid && remoteJid === allowedJid) return true;
  }
  await reply(
    sock,
    remoteJid,
    msg,
    [
      '🎮 *MINI GAME & TEBAK KATA KHUSUS GRUP RESMI*',
      'Semua fitur mini game dan tebak kata hanya dapat dimainkan di grup resmi berikut (tidak bisa di PM atau grup lain):',
      '',
      `👉 *Gabung Grup:* ${GAME_GROUP_URL}`,
      '',
      '_Fitur lainnya selain game tetap bebas digunakan di mana saja._',
    ].join('\n')
  );
  return false;
}

export function getTopTeam(profile) {
  const owned = Object.entries(profile.zoo || {})
    .filter(([, qty]) => qty > 0)
    .map(([id]) => ANIMAL_MAP[id])
    .filter(Boolean)
    .sort((a, b) => b.power - a.power);
  const team = owned.slice(0, 3);
  const petBuff = getPetBuff(profile);
  const pet = petBuff?.pet || null;
  const petBonus = petBuff ? Math.max(2, Math.round(pet.power * (petBuff.powerPct / 100))) : 0;
  const rawPower = team.reduce((s, a) => s + a.power, 0) + profile.level * 10 + petBonus;
  const elixirActive = (profile.elixirUntil || 0) > Date.now();
  const basePower = elixirActive ? Math.round(rawPower * 1.2) : rawPower;
  return { team, basePower, pet, elixirActive };
}
