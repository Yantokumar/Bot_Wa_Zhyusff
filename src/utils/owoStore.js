import { promises as fs } from 'node:fs';
import path from 'node:path';
import { normalizePhoneNumber } from '../config.js';

const DATA_DIR = path.resolve('data');
const OWO_FILE = path.join(DATA_DIR, 'owo.json');
const OWO_CONFIG_FILE = path.join(DATA_DIR, 'owoConfig.json');
const DEFAULT_OWO_CONFIG = {
  locked: false,
  xpMultiplier: 1,
  huntCooldownMs: 10_000,
  globalLuck: false,
  botTreasury: 0,
};

export const ANIMALS = [
  // Common (~55%) - 30 hewan
  { id: 'semut', name: 'Semut', emoji: '🐜', rarity: 'Common', price: 6, power: 3, xp: 7, weight: 4 },
  { id: 'lebah', name: 'Lebah', emoji: '🐝', rarity: 'Common', price: 6, power: 3, xp: 7, weight: 4 },
  { id: 'tikus', name: 'Tikus', emoji: '🐭', rarity: 'Common', price: 7, power: 4, xp: 8, weight: 4 },
  { id: 'tupai', name: 'Tupai', emoji: '🐿️', rarity: 'Common', price: 7, power: 4, xp: 8, weight: 4 },
  { id: 'ayam', name: 'Ayam', emoji: '🐔', rarity: 'Common', price: 8, power: 5, xp: 9, weight: 4 },
  { id: 'katak', name: 'Katak', emoji: '🐸', rarity: 'Common', price: 8, power: 5, xp: 9, weight: 3.5 },
  { id: 'siput', name: 'Siput', emoji: '🐌', rarity: 'Common', price: 8, power: 4, xp: 8, weight: 3.5 },
  { id: 'bebek', name: 'Bebek', emoji: '🦆', rarity: 'Common', price: 9, power: 6, xp: 10, weight: 3.5 },
  { id: 'merpati', name: 'Merpati', emoji: '🕊️', rarity: 'Common', price: 9, power: 6, xp: 10, weight: 3.5 },
  { id: 'kucing', name: 'Kucing', emoji: '🐱', rarity: 'Common', price: 10, power: 6, xp: 10, weight: 3.5 },
  { id: 'kelinci', name: 'Kelinci', emoji: '🐰', rarity: 'Common', price: 10, power: 7, xp: 11, weight: 3.5 },
  { id: 'hamster', name: 'Hamster', emoji: '🐹', rarity: 'Common', price: 10, power: 6, xp: 10, weight: 3 },
  { id: 'domba', name: 'Domba', emoji: '🐑', rarity: 'Common', price: 11, power: 7, xp: 11, weight: 3 },
  { id: 'babi', name: 'Babi', emoji: '🐷', rarity: 'Common', price: 12, power: 8, xp: 12, weight: 3 },
  { id: 'kambing', name: 'Kambing', emoji: '🐐', rarity: 'Common', price: 12, power: 8, xp: 12, weight: 3 },
  { id: 'sapi', name: 'Sapi', emoji: '🐄', rarity: 'Common', price: 14, power: 9, xp: 13, weight: 2.5 },
  { id: 'ulat', name: 'Ulat', emoji: '🐛', rarity: 'Common', price: 6, power: 2, xp: 6, weight: 4 },
  { id: 'kumbang', name: 'Kumbang', emoji: '🐞', rarity: 'Common', price: 7, power: 4, xp: 8, weight: 4 },
  { id: 'nyamuk', name: 'Nyamuk', emoji: '🦟', rarity: 'Common', price: 5, power: 2, xp: 5, weight: 4 },
  { id: 'lalat', name: 'Lalat', emoji: '🪰', rarity: 'Common', price: 5, power: 2, xp: 5, weight: 4 },
  { id: 'laba', name: 'Laba-laba', emoji: '🕷️', rarity: 'Common', price: 8, power: 5, xp: 9, weight: 4 },
  { id: 'kalajengking', name: 'Kalajengking', emoji: '🦂', rarity: 'Common', price: 12, power: 10, xp: 12, weight: 3 },
  { id: 'ikan', name: 'Ikan', emoji: '🐟', rarity: 'Common', price: 8, power: 3, xp: 8, weight: 4 },
  { id: 'tropis', name: 'Ikan Tropis', emoji: '🐠', rarity: 'Common', price: 10, power: 4, xp: 10, weight: 3.5 },
  { id: 'cupang', name: 'Ikan Cupang', emoji: '🐡', rarity: 'Common', price: 12, power: 8, xp: 12, weight: 3 },
  { id: 'anakayam', name: 'Anak Ayam', emoji: '🐥', rarity: 'Common', price: 6, power: 2, xp: 6, weight: 4 },
  { id: 'pinguinkecil', name: 'Anak Pinguin', emoji: '🐤', rarity: 'Common', price: 7, power: 3, xp: 7, weight: 4 },
  { id: 'burungkecil', name: 'Burung Kecil', emoji: '🐦', rarity: 'Common', price: 9, power: 5, xp: 9, weight: 3.5 },
  { id: 'kupu', name: 'Kupu-kupu', emoji: '🦋', rarity: 'Common', price: 10, power: 2, xp: 10, weight: 3.5 },
  { id: 'jangkrik', name: 'Jangkrik', emoji: '🦗', rarity: 'Common', price: 7, power: 4, xp: 8, weight: 4 },

  // Uncommon (~25%) - 28 hewan
  { id: 'kepiting', name: 'Kepiting', emoji: '🦀', rarity: 'Uncommon', price: 18, power: 12, xp: 16, weight: 2 },
  { id: 'kura', name: 'Kura-kura', emoji: '🐢', rarity: 'Uncommon', price: 19, power: 13, xp: 17, weight: 2 },
  { id: 'monyet', name: 'Monyet', emoji: '🐒', rarity: 'Uncommon', price: 20, power: 13, xp: 18, weight: 2 },
  { id: 'landak', name: 'Landak', emoji: '🦔', rarity: 'Uncommon', price: 21, power: 14, xp: 19, weight: 2 },
  { id: 'rubah', name: 'Rubah', emoji: '🦊', rarity: 'Uncommon', price: 22, power: 15, xp: 20, weight: 2 },
  { id: 'bunglon', name: 'Bunglon', emoji: '🦎', rarity: 'Uncommon', price: 22, power: 14, xp: 20, weight: 1.8 },
  { id: 'rakun', name: 'Rakun', emoji: '🦝', rarity: 'Uncommon', price: 23, power: 15, xp: 21, weight: 1.8 },
  { id: 'rusa', name: 'Rusa', emoji: '🦌', rarity: 'Uncommon', price: 24, power: 16, xp: 22, weight: 1.8 },
  { id: 'beaver', name: 'Berang-berang', emoji: '🦫', rarity: 'Uncommon', price: 24, power: 16, xp: 22, weight: 1.8 },
  { id: 'serigala', name: 'Serigala', emoji: '🐺', rarity: 'Uncommon', price: 25, power: 18, xp: 24, weight: 1.6 },
  { id: 'burunghantu', name: 'Burung Hantu', emoji: '🦉', rarity: 'Uncommon', price: 26, power: 19, xp: 25, weight: 1.6 },
  { id: 'ular', name: 'Ular', emoji: '🐍', rarity: 'Uncommon', price: 27, power: 20, xp: 26, weight: 1.6 },
  { id: 'kangguru', name: 'Kanguru', emoji: '🦘', rarity: 'Uncommon', price: 28, power: 21, xp: 27, weight: 1.5 },
  { id: 'flamingo', name: 'Flamingo', emoji: '🦩', rarity: 'Uncommon', price: 28, power: 20, xp: 27, weight: 1.5 },
  { id: 'udang', name: 'Udang', emoji: '🦐', rarity: 'Uncommon', price: 16, power: 8, xp: 14, weight: 2 },
  { id: 'cumi', name: 'Cumi-cumi', emoji: '🦑', rarity: 'Uncommon', price: 22, power: 12, xp: 20, weight: 1.8 },
  { id: 'lobster', name: 'Lobster', emoji: '🦞', rarity: 'Uncommon', price: 25, power: 18, xp: 24, weight: 1.6 },
  { id: 'kelelawaar_kecil', name: 'Tikus Got', emoji: '🐀', rarity: 'Uncommon', price: 20, power: 12, xp: 18, weight: 2 },
  { id: 'burung_biru', name: 'Gagak Hitam', emoji: '🐦‍⬛', rarity: 'Uncommon', price: 22, power: 14, xp: 20, weight: 1.8 },
  { id: 'kakatua', name: 'Kakatua', emoji: '🦜', rarity: 'Uncommon', price: 28, power: 18, xp: 26, weight: 1.5 },
  { id: 'angsa', name: 'Angsa', emoji: '🦢', rarity: 'Uncommon', price: 26, power: 16, xp: 24, weight: 1.6 },
  { id: 'musang', name: 'Musang', emoji: '🦨', rarity: 'Uncommon', price: 24, power: 15, xp: 22, weight: 1.8 },
  { id: 'beruang_madu', name: 'Beruang Madu', emoji: '🐻', rarity: 'Uncommon', price: 30, power: 22, xp: 28, weight: 1.5 },
  { id: 'panda_merah', name: 'Luwak', emoji: '🦡', rarity: 'Uncommon', price: 28, power: 18, xp: 26, weight: 1.5 },
  { id: 'koala_kecil', name: 'Kungkang', emoji: '🦥', rarity: 'Uncommon', price: 26, power: 16, xp: 24, weight: 1.6 },
  { id: 'llama', name: 'Llama', emoji: '🦙', rarity: 'Uncommon', price: 27, power: 17, xp: 25, weight: 1.6 },
  { id: 'berang_laut', name: 'Berang Laut', emoji: '🦦', rarity: 'Uncommon', price: 29, power: 19, xp: 27, weight: 1.5 },
  { id: 'keledai', name: 'Keledai', emoji: '🫏', rarity: 'Uncommon', price: 25, power: 17, xp: 23, weight: 1.6 },

  // Rare (~12%) - 23 hewan
  { id: 'merak', name: 'Merak', emoji: '🦚', rarity: 'Rare', price: 45, power: 30, xp: 36, weight: 1.2 },
  { id: 'kelelawar', name: 'Kelelawar', emoji: '🦇', rarity: 'Rare', price: 46, power: 31, xp: 37, weight: 1.2 },
  { id: 'pinguin', name: 'Pinguin', emoji: '🐧', rarity: 'Rare', price: 50, power: 32, xp: 40, weight: 1.1 },
  { id: 'koala', name: 'Koala', emoji: '🐨', rarity: 'Rare', price: 52, power: 34, xp: 42, weight: 1.1 },
  { id: 'lumba', name: 'Lumba-lumba', emoji: '🐬', rarity: 'Rare', price: 54, power: 35, xp: 44, weight: 1 },
  { id: 'panda', name: 'Panda', emoji: '🐼', rarity: 'Rare', price: 55, power: 36, xp: 45, weight: 1 },
  { id: 'zebra', name: 'Zebra', emoji: '🦓', rarity: 'Rare', price: 56, power: 37, xp: 46, weight: 1 },
  { id: 'jerapah', name: 'Jerapah', emoji: '🦒', rarity: 'Rare', price: 57, power: 38, xp: 47, weight: 1 },
  { id: 'gurita', name: 'Gurita', emoji: '🐙', rarity: 'Rare', price: 58, power: 38, xp: 48, weight: 1 },
  { id: 'elang', name: 'Elang', emoji: '🦅', rarity: 'Rare', price: 60, power: 40, xp: 50, weight: 1 },
  { id: 'buaya', name: 'Buaya', emoji: '🐊', rarity: 'Rare', price: 62, power: 42, xp: 52, weight: 0.9 },
  { id: 'unta', name: 'Unta', emoji: '🐪', rarity: 'Rare', price: 64, power: 43, xp: 54, weight: 0.9 },
  { id: 'macan_kumbang', name: 'Macan Kumbang', emoji: '🐆', rarity: 'Rare', price: 70, power: 50, xp: 60, weight: 0.8 },
  { id: 'hiu_martil', name: 'Ubur-ubur', emoji: '🪼', rarity: 'Rare', price: 75, power: 55, xp: 65, weight: 0.8 },
  { id: 'paus_orca', name: 'Paus Sembur', emoji: '🐳', rarity: 'Rare', price: 80, power: 60, xp: 70, weight: 0.7 },
  { id: 'singa_laut', name: 'Singa Laut', emoji: '🦭', rarity: 'Rare', price: 65, power: 45, xp: 55, weight: 0.9 },
  { id: 'walrus', name: 'Babi Hutan', emoji: '🐗', rarity: 'Rare', price: 68, power: 48, xp: 58, weight: 0.9 },
  { id: 'mantaray', name: 'Kerang Mutiara', emoji: '🐚', rarity: 'Rare', price: 72, power: 52, xp: 62, weight: 0.8 },
  { id: 'burung_unta', name: 'Kalkun', emoji: '🦃', rarity: 'Rare', price: 60, power: 40, xp: 50, weight: 1 },
  { id: 'komodo', name: 'Angsa Liar', emoji: '🪿', rarity: 'Rare', price: 78, power: 58, xp: 68, weight: 0.8 },
  { id: 'orangutan', name: 'Orangutan', emoji: '🦧', rarity: 'Rare', price: 76, power: 56, xp: 66, weight: 0.8 },
  { id: 'moose', name: 'Rusa Besar', emoji: '🫎', rarity: 'Rare', price: 74, power: 54, xp: 64, weight: 0.8 },
  { id: 'kuda', name: 'Kuda Balap', emoji: '🐎', rarity: 'Rare', price: 66, power: 46, xp: 56, weight: 0.9 },

  // Epic (~5%) - 18 hewan
  { id: 'kudanil', name: 'Kuda Nil', emoji: '🦛', rarity: 'Epic', price: 110, power: 68, xp: 82, weight: 0.7 },
  { id: 'badak', name: 'Badak', emoji: '🦏', rarity: 'Epic', price: 115, power: 72, xp: 86, weight: 0.7 },
  { id: 'singa', name: 'Singa', emoji: '🦁', rarity: 'Epic', price: 120, power: 75, xp: 90, weight: 0.6 },
  { id: 'gorila', name: 'Gorila', emoji: '🦍', rarity: 'Epic', price: 122, power: 76, xp: 92, weight: 0.6 },
  { id: 'harimau', name: 'Harimau', emoji: '🐯', rarity: 'Epic', price: 125, power: 78, xp: 95, weight: 0.6 },
  { id: 'macan', name: 'Macan Sumatra', emoji: '🐅', rarity: 'Epic', price: 128, power: 80, xp: 98, weight: 0.5 },
  { id: 'hiu', name: 'Hiu', emoji: '🦈', rarity: 'Epic', price: 130, power: 82, xp: 100, weight: 0.5 },
  { id: 'gajah', name: 'Gajah', emoji: '🐘', rarity: 'Epic', price: 140, power: 88, xp: 110, weight: 0.5 },
  { id: 'paus', name: 'Paus', emoji: '🐋', rarity: 'Epic', price: 145, power: 92, xp: 115, weight: 0.4 },
  { id: 'beruang_kutub', name: 'Beruang Kutub', emoji: '🐻‍❄️', rarity: 'Epic', price: 135, power: 85, xp: 105, weight: 0.5 },
  { id: 'banteng', name: 'Banteng', emoji: '🐂', rarity: 'Epic', price: 120, power: 75, xp: 90, weight: 0.6 },
  { id: 'paus_biru', name: 'Kerbau', emoji: '🐃', rarity: 'Epic', price: 160, power: 100, xp: 130, weight: 0.35 },
  { id: 'hiu_putih', name: 'Bison', emoji: '🦬', rarity: 'Epic', price: 155, power: 98, xp: 125, weight: 0.35 },
  { id: 'cheetah', name: 'Kuda Perang', emoji: '🐴', rarity: 'Epic', price: 130, power: 82, xp: 100, weight: 0.5 },
  { id: 'harimau_putih', name: 'Domba Tanduk', emoji: '🐏', rarity: 'Epic', price: 150, power: 95, xp: 120, weight: 0.4 },
  { id: 'unta_ganda', name: 'Unta Baktria', emoji: '🐫', rarity: 'Epic', price: 138, power: 86, xp: 108, weight: 0.45 },
  { id: 'anjing_penjaga', name: 'Anjing Penjaga', emoji: '🐶', rarity: 'Epic', price: 124, power: 77, xp: 94, weight: 0.55 },
  { id: 'ayam_jago', name: 'Ayam Jago', emoji: '🐓', rarity: 'Epic', price: 118, power: 74, xp: 88, weight: 0.6 },

  // Mythic (~2%) - 11 hewan
  { id: 'mamut', name: 'Mamut', emoji: '🦣', rarity: 'Mythic', price: 260, power: 150, xp: 190, weight: 0.45 },
  { id: 'unicorn', name: 'Unicorn', emoji: '🦄', rarity: 'Mythic', price: 280, power: 160, xp: 200, weight: 0.45 },
  { id: 'kraken', name: 'Kraken', emoji: '👾', rarity: 'Mythic', price: 290, power: 170, xp: 210, weight: 0.4 },
  { id: 'phoenix', name: 'Phoenix', emoji: '🐦‍🔥', rarity: 'Mythic', price: 300, power: 180, xp: 220, weight: 0.4 },
  { id: 'pegasus', name: 'Pegasus', emoji: '🪽', rarity: 'Mythic', price: 310, power: 185, xp: 230, weight: 0.35 },
  { id: 'hydra', name: 'Karang Purba', emoji: '🪸', rarity: 'Mythic', price: 350, power: 210, xp: 260, weight: 0.3 },
  { id: 'griffin', name: 'Bulu Griffin', emoji: '🪶', rarity: 'Mythic', price: 330, power: 200, xp: 250, weight: 0.3 },
  { id: 'chimera', name: 'Oni Merah', emoji: '👹', rarity: 'Mythic', price: 340, power: 205, xp: 255, weight: 0.3 },
  { id: 'cerberus', name: 'Cerberus', emoji: '🐕', rarity: 'Mythic', price: 360, power: 220, xp: 270, weight: 0.25 },
  { id: 'leviathan', name: 'Tengu', emoji: '👺', rarity: 'Mythic', price: 380, power: 240, xp: 300, weight: 0.25 },
  { id: 'pudel_raja', name: 'Pudel Raja', emoji: '🐩', rarity: 'Mythic', price: 295, power: 175, xp: 215, weight: 0.38 },

  // Legendary (~1%) - 10 hewan
  { id: 'dodo', name: 'Burung Dodo', emoji: '🦤', rarity: 'Legendary', price: 500, power: 290, xp: 360, weight: 0.3 },
  { id: 'dinosaurus', name: 'Dinosaurus', emoji: '🦖', rarity: 'Legendary', price: 550, power: 320, xp: 400, weight: 0.28 },
  { id: 'sauropoda', name: 'Brontosaurus', emoji: '🦕', rarity: 'Legendary', price: 570, power: 335, xp: 420, weight: 0.25 },
  { id: 'naga', name: 'Naga', emoji: '🐉', rarity: 'Legendary', price: 600, power: 350, xp: 450, weight: 0.22 },
  { id: 'bahamut', name: 'Bahamut', emoji: '🐲', rarity: 'Legendary', price: 750, power: 450, xp: 550, weight: 0.15 },
  { id: 'tiamat', name: 'Naga Api', emoji: '🔥', rarity: 'Legendary', price: 800, power: 500, xp: 600, weight: 0.12 },
  { id: 'megalodon', name: 'Naga Petir', emoji: '⚡', rarity: 'Legendary', price: 700, power: 420, xp: 520, weight: 0.18 },
  { id: 'cthulhu', name: 'Cthulhu', emoji: '👽', rarity: 'Legendary', price: 1000, power: 666, xp: 999, weight: 0.05 },
  { id: 'kumbang_emas', name: 'Kumbang Emas', emoji: '🪲', rarity: 'Legendary', price: 620, power: 365, xp: 470, weight: 0.2 },
  { id: 'kucing_emas', name: 'Kucing Emas', emoji: '🐈', rarity: 'Legendary', price: 650, power: 380, xp: 490, weight: 0.19 },

  // Secret - 5 hewan (Hanya dari .hunt, probabilitas sangat kecil)
  { id: 'ghost_rabbit', name: 'Hantu Kelinci', emoji: '👻', rarity: 'Secret', price: 2500, power: 1000, xp: 1500, weight: 0.01 },
  { id: 'stone_golem', name: 'Golem Batu', emoji: '🗿', rarity: 'Secret', price: 2800, power: 1200, xp: 1800, weight: 0.008 },
  { id: 'shadow_cat', name: 'Kucing Bayangan', emoji: '🐈‍⬛', rarity: 'Secret', price: 3000, power: 1400, xp: 2000, weight: 0.007 },
  { id: 'mist_wolf', name: 'Skeleton lord', emoji: '💀', rarity: 'Secret', price: 3500, power: 1600, xp: 2500, weight: 0.005 },
  { id: 'ash_phoenix', name: 'slime iblis', emoji: '🌑', rarity: 'Secret', price: 5000, power: 2000, xp: 3000, weight: 0.003 },
];

export const RARITY_ORDER = ['Common', 'Uncommon', 'Rare', 'Epic', 'Mythic', 'Legendary', 'Secret'];
const LUCKY_RARITIES = new Set(['Rare', 'Epic', 'Mythic', 'Legendary', 'Secret']);

export const SHOP_ITEMS = [
  { id: 'charm', name: 'Lucky Charm', emoji: '🍀', price: 150, desc: 'Naikkan peluang Rare–Legendary 2.5× selama 15 menit' },
  { id: 'shield', name: 'Shield', emoji: '🛡️', price: 120, desc: 'Menahan 1× percobaan .rob dari pemain lain' },
  { id: 'drink', name: 'Energy Drink', emoji: '⚡', price: 100, desc: 'Cooldown .hunt jadi 4 detik selama 10 menit' },
  { id: 'xpboost', name: 'XP Booster', emoji: '✨', price: 110, desc: '2× XP dari .hunt selama 10 menit' },
  { id: 'elixir', name: 'Battle Elixir', emoji: '🧪', price: 130, desc: '+20% power di .battle/.duel/.boss selama 15 menit' },
];
export const SHOP_MAP = Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i]));

export const SULTAN_MIN_BALANCE = 5_000_000;
export const SULTAN_VAULT_STEP = 5_000_000;
export const SULTAN_VAULT_MAX_LEVEL = 10;

export const SULTAN_ITEMS = [
  { id: 'vip7', name: 'VIP Pass (7 Hari)', emoji: '💎', price: 10_000_000, desc: 'Cooldown .hunt/.work cepat, bebas pajak .give 3%, badge 💎 VIP (7 hari)' },
  { id: 'vip30', name: 'VIP Pass (30 Hari)', emoji: '👑', price: 100_000_000, desc: 'Semua benefit 💎 VIP selama 30 hari penuh' },
  { id: 'goldencrate', name: 'Golden Ticket Crate', emoji: '🎫', price: 1_000_000, desc: 'Gacha Sultan: 1× hewan Epic–Secret + 1 Sultan Shard' },
  { id: 'jackpotcrate', name: 'Jackpot Sultan Crate', emoji: '🎰', price: 10_000_000, desc: 'Gacha Sultan: 2× hewan Mythic–Secret + 2–4 Sultan Shard' },
  { id: 'asuransi', name: 'Asuransi Dompet (7 Hari)', emoji: '🏦', price: 3_000_000, desc: 'Kebal dari .rob selama 7 hari tanpa habis' },
  { id: 'brankas', name: 'Brankas Sultan (+5 Juta Bank)', emoji: '🔐', price: 5_000_000, desc: 'Naikkan kapasitas .bank +5.000.000 🪙 permanen (maks. Lv.10)' },
];
export const SULTAN_MAP = Object.fromEntries(SULTAN_ITEMS.map((i) => [i.id, i]));

export const ASSET_MAX_LEVEL = 5;
export const WEALTH_TAX_THRESHOLD = 50_000_000;
export const SULTAN_ASSETS = [
  { id: 'zoovip', name: 'Kebun Binatang VIP', emoji: '🦁', basePrice: 50_000_000, dailyIncomePerLevel: 250_000 },
  { id: 'tambang', name: 'Tambang Koin', emoji: '⛏️', basePrice: 75_000_000, dailyIncomePerLevel: 400_000 },
  { id: 'bankpribadi', name: 'Bank Pribadi', emoji: '🏛️', basePrice: 120_000_000, dailyIncomePerLevel: 700_000 },
];
export const SULTAN_ASSET_MAP = Object.fromEntries(SULTAN_ASSETS.map((a) => [a.id, a]));

export function getAssetUpgradeCost(asset, currentLevel = 0) {
  if (!asset || currentLevel >= ASSET_MAX_LEVEL) return 0;
  return asset.basePrice * (2 ** Math.max(0, currentLevel));
}

export function getAssetDailyIncome(profile) {
  const assets = profile?.assets || {};
  return SULTAN_ASSETS.reduce((sum, a) => sum + (assets[a.id] || 0) * a.dailyIncomePerLevel, 0);
}

export function getTotalAssetValue(profile) {
  const assets = profile?.assets || {};
  return SULTAN_ASSETS.reduce((sum, a) => {
    const lv = Math.max(0, assets[a.id] || 0);
    return sum + (lv > 0 ? a.basePrice * ((2 ** lv) - 1) : 0);
  }, 0);
}

export function getTotalWealth(profile) {
  return (profile?.coins || 0) + (profile?.bank || 0) + getTotalAssetValue(profile);
}

export function collectDailyWealthTax(profile, today) {
  if (!profile || profile.lastTaxDate === today) return 0;
  profile.lastTaxDate = today;
  const liquid = (profile.coins || 0) + (profile.bank || 0);
  const totalWealth = liquid + getTotalAssetValue(profile);
  if (totalWealth <= WEALTH_TAX_THRESHOLD || liquid <= WEALTH_TAX_THRESHOLD) return 0;

  const excess = totalWealth - WEALTH_TAX_THRESHOLD;
  const rawTax = Math.floor(excess * 0.01);
  const maxDeductible = Math.max(0, liquid - WEALTH_TAX_THRESHOLD);
  const tax = Math.min(rawTax, maxDeductible);
  if (tax <= 0) return 0;

  const fromCoins = Math.min(profile.coins || 0, tax);
  profile.coins = Math.max(0, (profile.coins || 0) - fromCoins);
  const rem = tax - fromCoins;
  if (rem > 0) {
    profile.bank = Math.max(0, (profile.bank || 0) - rem);
  }
  return tax;
}

export function isVip(profile, now = Date.now()) {
  return (profile?.vipUntil || 0) > now;
}

export function markDiscovered(profile, animalId) {
  if (!Array.isArray(profile.discovered)) profile.discovered = [];
  if (!profile.discovered.includes(animalId)) profile.discovered.push(animalId);
}

export const TITLES = [
  { id: 'pemula', name: 'Pemula OwO', desc: 'Capai Level 2', check: (p) => (p.level || 1) >= 2, buff: { xp: 1.05 } },
  { id: 'kolektor', name: 'Kolektor Hewan', desc: 'Miliki 15+ hewan di .zoo', check: (p) => Object.values(p.zoo || {}).reduce((a, b) => a + b, 0) >= 15, buff: { sell: 1.05 } },
  { id: 'petarung', name: 'Petarung Tangguh', desc: 'Menang 5× .battle/.duel', check: (p) => (p.wins || 0) >= 5, buff: { power: 1.05 } },
  { id: 'naga', name: 'Pemburu Naga', desc: 'Miliki Naga 🐉 di .zoo', check: (p) => (p.zoo?.naga || 0) >= 1, buff: { power: 1.10 } },
  { id: 'sultan', name: 'Sultan Grup', desc: 'Kumpulkan 5.000+ 🪙', check: (p) => (p.coins || 0) >= 5000, buff: { work: 1.10 } },
  { id: 'legenda', name: 'Legenda OwO', desc: 'Capai Level 10', check: (p) => (p.level || 1) >= 10, buff: { xp: 1.10, power: 1.05 } },
  { id: 'secret_hunter', name: 'Penemu Rahasia', desc: 'Miliki 1+ Hewan Secret 🔘', check: (p) => ANIMALS.filter(a => a.rarity === 'Secret').some(a => (p.zoo?.[a.id] || 0) > 0), buff: { power: 1.15, sell: 1.15 } },
  { id: 'zoo_master', name: 'Master Zoo', desc: 'Temukan 80+ jenis hewan unik', check: (p) => (p.discovered?.length || 0) >= 80, buff: { huntCd: 2000 } },
  { id: 'sultan_sejati', name: 'Sultan Sejati', desc: 'Kumpulkan 5+ Sultan Shard dari Crate Sultan', check: (p) => (p.sultanShards || 0) >= 5, buff: { xp: 1.15, sell: 1.15, work: 1.2 } },
  { id: 'dermawan', name: 'Dermawan Grup', desc: 'Bagikan 100.000+ 🪙 lewat .hujan/.giveaway', check: (p) => (p.donated || 0) >= 100_000, buff: { xp: 1.1, work: 1.15 } },
];

export const PET_RARITY_BUFFS = {
  Common: { huntXpPct: 10, powerPct: 10, workCoinsPct: 5, desc: '+10% XP .hunt, +10% Power, +5% Gaji .work' },
  Uncommon: { huntXpPct: 15, powerPct: 15, workCoinsPct: 10, desc: '+15% XP .hunt, +15% Power, +10% Gaji .work' },
  Rare: { huntXpPct: 22, powerPct: 20, workCoinsPct: 15, desc: '+22% XP .hunt, +20% Power, +15% Gaji .work' },
  Epic: { huntXpPct: 30, powerPct: 28, workCoinsPct: 22, desc: '+30% XP .hunt, +28% Power, +22% Gaji .work' },
  Mythic: { huntXpPct: 40, powerPct: 35, workCoinsPct: 30, desc: '+40% XP .hunt, +35% Power, +30% Gaji .work' },
  Legendary: { huntXpPct: 55, powerPct: 45, workCoinsPct: 40, desc: '+55% XP .hunt, +45% Power, +40% Gaji .work' },
  Secret: { huntXpPct: 75, powerPct: 60, workCoinsPct: 55, desc: '+75% XP .hunt, +60% Power, +55% Gaji .work' },
};

export function getPetBuff(profile) {
  const pet = profile?.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
  if (!pet) return null;
  return { pet, ...(PET_RARITY_BUFFS[pet.rarity] || PET_RARITY_BUFFS.Common) };
}

export function getActiveBuffs(profile) {
  const activeTitle = TITLES.find(t => t.name === profile.title);
  return activeTitle ? activeTitle.buff : {};
}

export function getUnlockedTitles(profile) {
  return TITLES.filter((t) => t.check(profile));
}

export function getBankCapacity(levelOrProfile = 1, vaultLevel = 0) {
  const isObj = levelOrProfile && typeof levelOrProfile === 'object';
  const level = isObj ? (levelOrProfile.level || 1) : levelOrProfile;
  const vault = isObj ? (levelOrProfile.vaultLevel || 0) : vaultLevel;
  return 100_000 + (Math.max(1, level) - 1) * 50_000 + Math.max(0, vault) * SULTAN_VAULT_STEP;
}

export function getLoanLimit(level = 1) {
  return 50_000 + (Math.max(1, level) - 1) * 25_000;
}

export const LOAN_PLANS = [
  { id: '1', name: 'Kilat', hours: 12, interestRate: 0.1, limitRatio: 0.5 },
  { id: '2', name: 'Harian', hours: 24, interestRate: 0.2, limitRatio: 0.75 },
  { id: '3', name: 'Besar', hours: 48, interestRate: 0.35, limitRatio: 1.0 },
];

export const QUEST_POOL = [
  { id: 'hunt', title: 'Berburu 5× (.hunt)', target: 5, coins: 1200, xp: 40 },
  { id: 'battle', title: 'Menang 2× Battle/Duel', target: 2, coins: 1500, xp: 50 },
  { id: 'play', title: 'Main 3× Mini Game (.slot/.cf/.dice/.rps/.bj)', target: 3, coins: 1000, xp: 35 },
  { id: 'pray', title: 'Berdoa 1× (.pray)', target: 1, coins: 800, xp: 25 },
];

export function ensureDailyQuests(profile, dateStr) {
  if (profile.dailyQuest?.date === dateStr && Array.isArray(profile.dailyQuest.tasks)) {
    return profile.dailyQuest;
  }
  const shuffled = [...QUEST_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
  profile.dailyQuest = {
    date: dateStr,
    tasks: shuffled.map((q) => ({ ...q, progress: 0, claimed: false })),
  };
  return profile.dailyQuest;
}

export function advanceQuest(profile, questId, dateStr, amount = 1) {
  const dq = ensureDailyQuests(profile, dateStr);
  for (const task of dq.tasks) {
    if (task.id === questId && !task.claimed) {
      task.progress = Math.min(task.target, task.progress + amount);
    }
  }
}

export const ANIMAL_MAP = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

export function rollAnimal({ lucky = false, ownerLucky = false } = {}) {
  const boost = ownerLucky ? 5 : lucky ? 2.5 : 1;
  const weights = ANIMALS.map((a) => (boost > 1 && LUCKY_RARITIES.has(a.rarity) ? a.weight * boost : a.weight));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let r = Math.random() * total;
  for (let i = 0; i < ANIMALS.length; i++) {
    r -= weights[i];
    if (r <= 0) return ANIMALS[i];
  }
  return ANIMALS[0];
}

export function rollAnimalByRarity(rarity) {
  const pool = ANIMALS.filter((a) => a.rarity === rarity);
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

let cache = null;
let writeQueue = Promise.resolve();
const lidToPhone = new Map();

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
  const altJid = msg?.key?.participantAlt || msg?.key?.remoteJidAlt || '';
  const senderStr = String(senderJid || '');
  if (senderStr.endsWith('@lid')) {
    const lidBase = normalizePhoneNumber(senderStr);
    if (altJid) {
      const phoneKey = normalizePhoneNumber(altJid);
      if (lidBase && phoneKey) lidToPhone.set(lidBase, phoneKey);
      if (phoneKey) return phoneKey;
    }
    if (lidBase && lidToPhone.has(lidBase)) return lidToPhone.get(lidBase);
  }
  return (
    normalizePhoneNumber(altJid || senderJid) ||
    senderStr.split('@')[0]
  );
}

async function mergeLidIfPresent(lidKey, phoneKey) {
  if (!lidKey || !phoneKey || lidKey === phoneKey) return;
  const all = await loadAll();
  const stray = all[lidKey];
  if (!stray) return;
  const target = all[phoneKey] || (await getOwoProfile(phoneKey));
  target.coins += stray.coins || 0;
  target.bank = (target.bank || 0) + (stray.bank || 0);
  for (const [id, qty] of Object.entries(stray.zoo || {})) {
    if (qty > 0) target.zoo[id] = (target.zoo[id] || 0) + qty;
  }
  for (const id of stray.discovered || []) {
    markDiscovered(target, id);
  }
  delete all[lidKey];
  all[phoneKey] = target;
  await saveAll(all);
}

export async function resolveOwoTargetKey({ sock, remoteJid, targetJid }) {
  const raw = String(targetJid || '');
  if (!raw) return '';
  if (!raw.endsWith('@lid')) {
    return normalizePhoneNumber(raw) || raw.split('@')[0];
  }
  const lidBase = normalizePhoneNumber(raw);
  if (lidBase && lidToPhone.has(lidBase)) {
    const phoneKey = lidToPhone.get(lidBase);
    await mergeLidIfPresent(lidBase, phoneKey);
    return phoneKey;
  }
  if (remoteJid?.endsWith('@g.us') && sock?.groupMetadata) {
    try {
      const meta = await sock.groupMetadata(remoteJid);
      for (const p of meta?.participants || []) {
        const lid = p.lid || (p.id?.endsWith('@lid') ? p.id : '');
        const phone = p.phoneNumber || (p.id?.endsWith('@s.whatsapp.net') ? p.id : '');
        const lKey = normalizePhoneNumber(lid);
        const pKey = normalizePhoneNumber(phone);
        if (lKey && pKey) lidToPhone.set(lKey, pKey);
      }
    } catch {
      // Abaikan jika gagal mengambil metadata grup
    }
  }
  const resolved = (lidBase && lidToPhone.get(lidBase)) || lidBase || raw.split('@')[0];
  if (lidBase && resolved !== lidBase) {
    await mergeLidIfPresent(lidBase, resolved);
  }
  return resolved;
}

export async function getOwoProfile(userKey, name = '') {
  const all = await loadAll();
  if (!all[userKey]) {
    all[userKey] = {
      name: name || userKey,
      coins: 500,
      bank: 0,
      xp: 0,
      level: 1,
      streak: 0,
      lastDaily: '',
      lastHunt: 0,
      lastBattle: 0,
      lastPray: 0,
      lastRob: 0,
      lastWork: 0,
      wins: 0,
      title: '',
      charmUntil: 0,
      energyUntil: 0,
      xpBoostUntil: 0,
      elixirUntil: 0,
      ownerLuckUntil: 0,
      autoWin: false,
      vipUntil: 0,
      insuranceUntil: 0,
      vaultLevel: 0,
      sultanShards: 0,
      donated: 0,
      assets: {},
      lastAssetClaim: 0,
      lastTaxDate: '',
      pet: null,
      dailyQuest: null,
      loan: null,
      jailedUntil: 0,
      discovered: [],
      items: { shield: 0 },
      zoo: {},
    };
    await saveAll(all);
  } else {
    if (!all[userKey].items) all[userKey].items = { shield: 0 };
    if (typeof all[userKey].bank !== 'number') all[userKey].bank = 0;
    if (all[userKey].loan === undefined) all[userKey].loan = null;
    if (typeof all[userKey].jailedUntil !== 'number') all[userKey].jailedUntil = 0;
    if (typeof all[userKey].ownerLuckUntil !== 'number') all[userKey].ownerLuckUntil = 0;
    if (typeof all[userKey].autoWin !== 'boolean') all[userKey].autoWin = false;
    if (typeof all[userKey].vipUntil !== 'number') all[userKey].vipUntil = 0;
    if (typeof all[userKey].insuranceUntil !== 'number') all[userKey].insuranceUntil = 0;
    if (typeof all[userKey].vaultLevel !== 'number') all[userKey].vaultLevel = 0;
    if (typeof all[userKey].sultanShards !== 'number') all[userKey].sultanShards = 0;
    if (typeof all[userKey].donated !== 'number') all[userKey].donated = 0;
    if (!all[userKey].assets || typeof all[userKey].assets !== 'object') all[userKey].assets = {};
    if (typeof all[userKey].lastAssetClaim !== 'number') all[userKey].lastAssetClaim = 0;
    if (typeof all[userKey].lastTaxDate !== 'string') all[userKey].lastTaxDate = '';
    if (all[userKey].pet === undefined) all[userKey].pet = null;
    if (!Array.isArray(all[userKey].discovered)) all[userKey].discovered = [];
    if (name && all[userKey].name !== name) {
      all[userKey].name = name;
    }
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

export async function getAllOwoProfiles() {
  const all = await loadAll();
  return Object.entries(all).map(([key, p]) => ({ key, ...p }));
}

export async function getTopOwoProfiles(limit = 10) {
  const all = await loadAll();
  return Object.entries(all)
    .map(([key, p]) => ({ key, ...p }))
    .sort((a, b) => (b.coins + (b.bank || 0)) - (a.coins + (a.bank || 0)) || b.level - a.level)
    .slice(0, limit);
}

export async function getTopDermawanProfiles(limit = 10) {
  const all = await loadAll();
  return Object.entries(all)
    .map(([key, p]) => ({ key, ...p }))
    .filter((p) => (p.donated || 0) > 0)
    .sort((a, b) => (b.donated || 0) - (a.donated || 0) || b.level - a.level)
    .slice(0, limit);
}

let configCache = null;

export async function getOwoConfig() {
  if (configCache) return configCache;
  try {
    const raw = await fs.readFile(OWO_CONFIG_FILE, 'utf8');
    configCache = { ...DEFAULT_OWO_CONFIG, ...JSON.parse(raw) };
  } catch {
    configCache = { ...DEFAULT_OWO_CONFIG };
  }
  return configCache;
}

export async function updateOwoConfig(updater) {
  const cfg = await getOwoConfig();
  await updater(cfg);
  configCache = cfg;
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OWO_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

export async function resetOwoConfig() {
  return updateOwoConfig((cfg) => {
    const treasury = cfg.botTreasury || 0;
    Object.assign(cfg, DEFAULT_OWO_CONFIG, { botTreasury: treasury });
  });
}

export async function addBotTreasury(amount) {
  const n = Math.floor(Number(amount) || 0);
  if (n <= 0) return (await getOwoConfig()).botTreasury || 0;
  const cfg = await updateOwoConfig((c) => {
    c.botTreasury = (c.botTreasury || 0) + n;
  });
  return cfg.botTreasury;
}

export async function takeBotTreasury(amount) {
  const n = Math.floor(Number(amount) || 0);
  const cfg = await getOwoConfig();
  const current = cfg.botTreasury || 0;
  if (n <= 0 || n > current) {
    return { ok: false, current };
  }
  const updated = await updateOwoConfig((c) => {
    c.botTreasury = Math.max(0, (c.botTreasury || 0) - n);
  });
  return { ok: true, taken: n, remaining: updated.botTreasury };
}

export async function resetOwoProfile(userKey) {
  const all = await loadAll();
  delete all[userKey];
  await saveAll(all);
}
