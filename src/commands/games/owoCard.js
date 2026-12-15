import sharp from 'sharp';
import { ANIMALS, getBankCapacity, isVip } from '../../utils/owoStore.js';

const RARITY_THEMES = {
  Common: { bg1: '#1e293b', bg2: '#334155', accent: '#94a3b8', stars: '★☆☆☆☆☆' },
  Uncommon: { bg1: '#064e3b', bg2: '#065f46', accent: '#34d399', stars: '★★☆☆☆☆' },
  Rare: { bg1: '#0c4a6e', bg2: '#0369a1', accent: '#38bdf8', stars: '★★★☆☆☆' },
  Epic: { bg1: '#3b0764', bg2: '#581c87', accent: '#c084fc', stars: '★★★★☆☆' },
  Mythic: { bg1: '#78350f', bg2: '#b45309', accent: '#fbbf24', stars: '★★★★★☆' },
  Legendary: { bg1: '#7f1d1d', bg2: '#991b1b', accent: '#f87171', stars: '★★★★★★' },
  Secret: { bg1: '#09090b', bg2: '#18181b', accent: '#e879f9', stars: '✦ SECRET ✦' },
};

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function renderHuntCard(animal, { gainedXp, isNew = false, qty = 1 } = {}) {
  const theme = RARITY_THEMES[animal.rarity] || RARITY_THEMES.Common;
  const idx = ANIMALS.findIndex((a) => a.id === animal.id) + 1;
  const code = `#${String(Math.max(1, idx)).padStart(3, '0')}`;
  const initial = esc(animal.name.slice(0, 2).toUpperCase());

  const svg = `<svg width="640" height="320" viewBox="0 0 640 320" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${theme.bg1}"/>
      <stop offset="100%" stop-color="${theme.bg2}"/>
    </linearGradient>
  </defs>
  <rect width="640" height="320" rx="22" fill="url(#bg)"/>
  <rect x="10" y="10" width="620" height="300" rx="18" fill="none" stroke="${theme.accent}" stroke-width="3" stroke-opacity="0.8"/>

  <rect x="28" y="26" width="150" height="32" rx="16" fill="${theme.accent}" fill-opacity="0.22" stroke="${theme.accent}" stroke-width="1.5"/>
  <text x="103" y="47" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${theme.accent}" text-anchor="middle">${esc(animal.rarity.toUpperCase())}</text>

  <text x="610" y="47" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${theme.accent}" text-anchor="end">${esc(theme.stars)}</text>
  ${isNew ? '<rect x="188" y="26" width="76" height="32" rx="16" fill="#22c55e"/><text x="226" y="47" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff" text-anchor="middle">BARU!</text>' : ''}

  <circle cx="115" cy="158" r="64" fill="${theme.accent}" fill-opacity="0.16" stroke="${theme.accent}" stroke-width="3"/>
  <circle cx="115" cy="158" r="52" fill="none" stroke="${theme.accent}" stroke-width="1.2" stroke-dasharray="5 4"/>
  <text x="115" y="168" font-family="Arial, sans-serif" font-size="40" font-weight="bold" fill="#ffffff" text-anchor="middle">${initial}</text>
  <text x="115" y="195" font-family="Arial, sans-serif" font-size="13" fill="${theme.accent}" text-anchor="middle">${code}</text>

  <text x="210" y="128" font-family="Arial, sans-serif" font-size="14" fill="#cbd5e1" letter-spacing="2">HUNT CREATURE CARD</text>
  <text x="210" y="168" font-family="Arial, sans-serif" font-size="34" font-weight="bold" fill="#ffffff">${esc(animal.name)}</text>
  <text x="210" y="196" font-family="Arial, sans-serif" font-size="15" fill="${theme.accent}">Koleksi di Zoo: ${qty} ekor</text>

  <rect x="210" y="224" width="126" height="62" rx="12" fill="#0f172a" fill-opacity="0.55" stroke="${theme.accent}" stroke-opacity="0.35"/>
  <text x="273" y="247" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">POWER</text>
  <text x="273" y="273" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="middle">${animal.power}</text>

  <rect x="348" y="224" width="126" height="62" rx="12" fill="#0f172a" fill-opacity="0.55" stroke="${theme.accent}" stroke-opacity="0.35"/>
  <text x="411" y="247" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">XP</text>
  <text x="411" y="273" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#38bdf8" text-anchor="middle">+${gainedXp ?? animal.xp}</text>

  <rect x="486" y="224" width="126" height="62" rx="12" fill="#0f172a" fill-opacity="0.55" stroke="${theme.accent}" stroke-opacity="0.35"/>
  <text x="549" y="247" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">HARGA JUAL</text>
  <text x="549" y="273" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#fbbf24" text-anchor="middle">${animal.price}</text>
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function renderProfileCard(profile) {
  const needXp = profile.level * 100;
  const xpRatio = Math.max(0, Math.min(1, (profile.xp || 0) / Math.max(1, needXp)));
  const xpWidth = Math.round(370 * xpRatio);
  const totalAnimals = Object.values(profile.zoo || {}).reduce((a, b) => a + b, 0);
  const discoveredCount = new Set([
    ...(profile.discovered || []),
    ...Object.keys(profile.zoo || {}).filter((k) => (profile.zoo[k] || 0) > 0),
  ]).size;
  const cap = getBankCapacity(profile);
  const vipActive = isVip(profile);
  const initial = esc((profile.name || 'M').slice(0, 2).toUpperCase());

  const svg = `<svg width="640" height="340" viewBox="0 0 640 340" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="pbg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
  </defs>
  <rect width="640" height="340" rx="22" fill="url(#pbg)"/>
  <rect x="10" y="10" width="620" height="320" rx="18" fill="none" stroke="#818cf8" stroke-width="2.5" stroke-opacity="0.7"/>

  <circle cx="92" cy="96" r="50" fill="#4f46e5" fill-opacity="0.3" stroke="#818cf8" stroke-width="3"/>
  <text x="92" y="108" font-family="Arial, sans-serif" font-size="32" font-weight="bold" fill="#ffffff" text-anchor="middle">${initial}</text>

  <text x="164" y="64" font-family="Arial, sans-serif" font-size="13" fill="#a5b4fc" letter-spacing="2">MURCHAA OWO PROFILE</text>
  <text x="164" y="98" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#ffffff">${esc(profile.name)}</text>
  <text x="164" y="124" font-family="Arial, sans-serif" font-size="14" fill="#fbbf24">${esc(profile.title ? `Gelar: ${profile.title}` : 'Belum memasang gelar')}</text>

  ${vipActive ? '<rect x="426" y="42" width="84" height="36" rx="18" fill="#0ea5e9"/><text x="468" y="65" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="#ffffff" text-anchor="middle">VIP</text>' : ''}
  <rect x="520" y="42" width="90" height="36" rx="18" fill="#4f46e5"/>
  <text x="565" y="65" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#ffffff" text-anchor="middle">LV. ${profile.level}</text>

  <text x="164" y="156" font-family="Arial, sans-serif" font-size="13" fill="#cbd5e1">XP: ${profile.xp} / ${needXp}</text>
  <rect x="164" y="166" width="370" height="14" rx="7" fill="#334155"/>
  <rect x="164" y="166" width="${Math.max(8, xpWidth)}" height="14" rx="7" fill="#38bdf8"/>

  <rect x="28" y="210" width="136" height="92" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="96" y="238" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">DOMPET</text>
  <text x="96" y="272" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#fbbf24" text-anchor="middle">${Number(profile.coins || 0).toLocaleString('id-ID')}</text>

  <rect x="176" y="210" width="136" height="92" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="244" y="238" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">BANK</text>
  <text x="244" y="272" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#34d399" text-anchor="middle">${Number(profile.bank || 0).toLocaleString('id-ID')}/${cap}</text>

  <rect x="324" y="210" width="136" height="92" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="392" y="238" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">DEX HEWAN</text>
  <text x="392" y="272" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#c084fc" text-anchor="middle">${discoveredCount}/${ANIMALS.length}</text>

  <rect x="472" y="210" width="140" height="92" rx="14" fill="#1e293b" stroke="#334155"/>
  <text x="542" y="238" font-family="Arial, sans-serif" font-size="12" fill="#94a3b8" text-anchor="middle">WINS / ZOO</text>
  <text x="542" y="272" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#f87171" text-anchor="middle">${profile.wins || 0} / ${totalAnimals}</text>
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
