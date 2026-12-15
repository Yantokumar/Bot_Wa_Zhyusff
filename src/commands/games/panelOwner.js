import { isOwner } from '../../config.js';
import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMAL_MAP,
  RARITY_ORDER,
  TITLES,
  getAllOwoProfiles,
  getBankCapacity,
  getOwoConfig,
  getOwoProfile,
  getOwoUserKey,
  markDiscovered,
  resetOwoConfig,
  resetOwoProfile,
  resolveOwoTargetKey,
  rollAnimalByRarity,
  takeBotTreasury,
  updateOwoConfig,
  updateOwoProfile,
} from '../../utils/owoStore.js';
import {
  findAnimalByQuery,
  formatCoins,
  formatCooldown,
  getRemainingBuffs,
} from './owoShared.js';

const SELF = new Set(['self', 'diri', 'me', 'saya']);
const MAX_COINS = 1_000_000_000_000;
const MAX_QTY = 10_000;
const MAX_MINUTES = 1_440;

const reply = (ctx, text, extra = {}) =>
  ctx.sock.sendMessage(ctx.remoteJid, { text, ...extra }, { quoted: ctx.msg });

function buildMenu(config) {
  const cdSec = Math.round((config.huntCooldownMs || 10_000) / 1000);
  return [
    '👑 *PANEL OWNER OWO*',
    `Status: ${config.locked ? '🔒 Dikunci' : '🟢 Aktif'} | XP: *${config.xpMultiplier}×* | CD: *${cdSec}d* | Luck Global: *${config.globalLuck ? 'ON' : 'OFF'}*`,
    `🏦 Kas Pajak Bot: *${formatCoins(config.botTreasury || 0)}*`,
    '',
    '⚙️ *SISTEM GLOBAL*',
    '• `.panelowner lock on|off` — Kunci/buka game OwO',
    '• `.panelowner xp <0.5-10>` — Pengali XP berburu',
    '• `.panelowner cooldown <2-300>` — Cooldown hunt (detik)',
    '• `.panelowner luck on|off` — Luck global (5× Rare–Secret)',
    '• `.panelowner resetconfig` — Reset pengaturan global',
    '',
    '💰 *EKONOMI & BANK*',
    '• `.panelowner uang @user|self <jumlah>` — Tambah koin',
    '• `.panelowner kuranguang @user|self <jumlah>` — Kurangi koin',
    '• `.panelowner setuang @user|self <jumlah>` — Set saldo dompet',
    '• `.panelowner bank @user|self <jumlah>` — Tambah saldo bank',
    '• `.panelowner kas` — Lihat saldo Kas Pajak Bot',
    '• `.panelowner transferkas @user|self <jumlah|all>` — Transfer dari kas bot',
    '• `.panelowner hujan <jumlah>` — Bagi koin ke semua pemain',
    '• `.panelowner hapuspinjaman @user|self` — Lunasi hutang bank',
    '',
    '🐾 *HEWAN, PET & GELAR*',
    '• `.panelowner pet @user|self <nama|rarity|random> [jml]` — Beri hewan',
    '• `.panelowner setpet @user|self <nama>` — Pasang pet partner',
    '• `.panelowner settitle @user|self <kode|clear>` — Pasang/hapus gelar',
    '',
    '✨ *BUFF, LEVEL & SANKSI*',
    '• `.panelowner ownerluck @user|self <menit|0>` — Set/hapus Hoki Owner',
    '• `.panelowner win @user|self on|off` — Menang 100% semua minigame',
    '• `.panelowner buff @user|self <charm|energy|xp|elixir|all> <menit>`',
    '• `.panelowner item @user|self shield <jumlah>` — Beri Shield',
    '• `.panelowner level @user|self <1-999>` — Set level pemain',
    '• `.panelowner xpuser @user|self <jumlah>` — Tambah XP pemain',
    '• `.panelowner resetcd @user|self` — Reset semua cooldown pemain',
    '• `.panelowner penjara @user <jam>` — Penjarakan pemain',
    '• `.panelowner bebas @user|self` — Bebaskan dari penjara',
    '',
    '📊 *INSPEKSI & DATABASE*',
    '• `.panelowner cek @user|self` — Cek detail profil pemain',
    '• `.panelowner stats` — Statistik database OwO',
    '• `.panelowner reset @user` — Hapus data OwO target',
  ].join('\n');
}

async function resolveTarget(ctx, parts) {
  const token = parts[1] || '';
  if (SELF.has(token.toLowerCase())) {
    return {
      self: true,
      targetKey: getOwoUserKey(ctx.senderJid, ctx.msg),
      mentionJid: null,
      rest: parts.slice(2),
    };
  }

  const msgTargets = extractTargetUsers(ctx.msg, '');
  if (msgTargets.length > 0) {
    const targetJid = msgTargets[0];
    const targetKey = await resolveOwoTargetKey({
      sock: ctx.sock,
      remoteJid: ctx.remoteJid,
      targetJid,
    });
    const consumedToken = token.startsWith('@');
    return {
      self: false,
      targetKey,
      mentionJid: targetJid,
      rest: parts.slice(consumedToken ? 2 : 1),
    };
  }

  if (/^(?:\+?62|08)\d{7,13}$/.test(token)) {
    const phoneTargets = extractTargetUsers(ctx.msg, token);
    if (phoneTargets.length > 0) {
      const targetJid = phoneTargets[0];
      const targetKey = await resolveOwoTargetKey({
        sock: ctx.sock,
        remoteJid: ctx.remoteJid,
        targetJid,
      });
      return {
        self: false,
        targetKey,
        mentionJid: targetJid,
        rest: parts.slice(2),
      };
    }
  }

  return null;
}

function parseIntInRange(raw, min, max) {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}

function resolveAnimalChoice(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  if (q === 'random' || q === 'acak') {
    const highPool = RARITY_ORDER.slice(2); // Rare..Secret
    const rarity = highPool[Math.floor(Math.random() * highPool.length)];
    return rollAnimalByRarity(rarity);
  }
  const matchedRarity = RARITY_ORDER.find((r) => r.toLowerCase() === q);
  if (matchedRarity) {
    return rollAnimalByRarity(matchedRarity);
  }
  return findAnimalByQuery(q);
}

async function handleGlobalAction(ctx, action, parts) {
  const val = (parts[1] || '').toLowerCase();

  if (action === 'lock' || action === 'luck') {
    if (!['on', 'off'].includes(val)) {
      await reply(ctx, `Format: *.panelowner ${action} on|off*`);
      return true;
    }
    const config = await updateOwoConfig((cfg) => {
      if (action === 'lock') cfg.locked = val === 'on';
      else cfg.globalLuck = val === 'on';
    });
    await reply(
      ctx,
      action === 'lock'
        ? `🔒 Game OwO ${config.locked ? 'dikunci' : 'dibuka kembali'}.`
        : `🍀 Luck global ${config.globalLuck ? 'diaktifkan' : 'dinonaktifkan'}.`
    );
    return true;
  }

  if (action === 'xp') {
    const n = Number(parts[1]);
    if (!Number.isFinite(n) || n < 0.5 || n > 10) {
      await reply(ctx, 'Nilai XP harus angka *0.5 sampai 10*. Contoh: *.panelowner xp 2*');
      return true;
    }
    await updateOwoConfig((cfg) => { cfg.xpMultiplier = n; });
    await reply(ctx, `✨ XP hunt sekarang dikalikan *${n}×*.`);
    return true;
  }

  if (action === 'cooldown' || action === 'cd') {
    const n = parseIntInRange(parts[1], 2, 300);
    if (n === null) {
      await reply(ctx, 'Cooldown harus bilangan bulat *2 sampai 300 detik*.');
      return true;
    }
    await updateOwoConfig((cfg) => { cfg.huntCooldownMs = n * 1000; });
    await reply(ctx, `⏱️ Cooldown hunt sekarang *${n} detik*.`);
    return true;
  }

  if (action === 'resetconfig') {
    await resetOwoConfig();
    await reply(ctx, '🔄 Pengaturan global OwO dikembalikan ke default.');
    return true;
  }

  if (action === 'hujan' || action === 'rain') {
    const amount = parseIntInRange(parts[1], 1, 100_000_000);
    if (amount === null) {
      await reply(ctx, 'Format: *.panelowner hujan <1-100000000>*\nContoh: *.panelowner hujan 5000*');
      return true;
    }
    const all = await getAllOwoProfiles();
    if (all.length === 0) {
      await reply(ctx, '📭 Belum ada pemain OwO terdaftar.');
      return true;
    }
    for (const p of all) {
      await updateOwoProfile(p.key, (prof) => {
        prof.coins = (prof.coins || 0) + amount;
      });
    }
    await reply(
      ctx,
      `🌧️ *HUJAN KOIN OWO!*\nBerhasil membagikan *${formatCoins(amount)}* ke *${all.length} pemain*!`
    );
    return true;
  }

  if (action === 'kas' || action === 'pajak' || action === 'treasury') {
    const cfg = await getOwoConfig();
    const bal = cfg.botTreasury || 0;
    await reply(
      ctx,
      [
        '🏦 *KAS PAJAK BOT OWO*',
        `• Saldo Kas Saat Ini: *${formatCoins(bal)}*`,
        '',
        'Transfer kas ke pemain / owner:',
        '• `.panelowner transferkas @user <jumlah|all>`',
        '• `.panelowner transferkas self <jumlah|all>`',
      ].join('\n')
    );
    return true;
  }

  if (action === 'stats') {
    const [config, all] = await Promise.all([getOwoConfig(), getAllOwoProfiles()]);
    const now = Date.now();
    let totalCoins = 0;
    let totalBank = 0;
    let jailed = 0;
    let activeLoans = 0;
    for (const p of all) {
      totalCoins += p.coins || 0;
      totalBank += p.bank || 0;
      if ((p.jailedUntil || 0) > now) jailed += 1;
      if (p.loan) activeLoans += 1;
    }
    const cdSec = Math.round((config.huntCooldownMs || 10_000) / 1000);
    await reply(
      ctx,
      [
        '📊 *STATISTIK DATABASE OWO*',
        `• Total Pemain: *${all.length}*`,
        `• Koin Dompet Beredar: *${formatCoins(totalCoins)}*`,
        `• Saldo Bank Total: *${formatCoins(totalBank)}*`,
        `• Pinjaman Aktif: *${activeLoans}* | Dipenjara: *${jailed}*`,
        `• Kas Pajak Bot: *${formatCoins(config.botTreasury || 0)}*`,
        `• Config: ${config.locked ? '🔒 Locked' : '🟢 Aktif'} | XP *${config.xpMultiplier}×* | CD *${cdSec}d* | Luck Global *${config.globalLuck ? 'ON' : 'OFF'}*`,
      ].join('\n')
    );
    return true;
  }

  return false;
}

const TARGET_ACTIONS = new Set([
  'uang', 'money', 'addmoney',
  'kuranguang', 'takemoney',
  'setuang', 'setmoney',
  'bank',
  'transferkas', 'kasgive', 'ambilkas',
  'hapuspinjaman', 'clearloan',
  'pet', 'givepet',
  'setpet', 'equip',
  'settitle',
  'ownerluck',
  'win', 'autowin', 'win100',
  'buff',
  'item',
  'level', 'setlevel',
  'xpuser', 'addxp',
  'resetcd',
  'penjara', 'jail',
  'bebas', 'unjail',
  'cek', 'info',
  'reset',
]);

async function handleTargetAction(ctx, action, parts) {
  if (!TARGET_ACTIONS.has(action)) return false;

  const target = await resolveTarget(ctx, parts);
  if (!target || !target.targetKey) {
    await reply(
      ctx,
      `❌ Target tidak ditemukan. Gunakan *@user*, *self*, atau reply pesan target.\nContoh: *.panelowner ${action} @user ...*`
    );
    return true;
  }

  const { self, targetKey, mentionJid, rest } = target;
  const label = self ? 'akun owner' : `@${targetKey}`;
  const notify = (text) => reply(ctx, text, mentionJid ? { mentions: [mentionJid] } : {});

  if (action === 'uang' || action === 'money' || action === 'addmoney') {
    const amount = parseIntInRange(rest[0], 1, MAX_COINS);
    if (amount === null) {
      await reply(ctx, 'Jumlah uang harus bilangan bulat positif (maks. 1.000.000.000.000).\nContoh: *.panelowner uang @user 1000000*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => { p.coins = (p.coins || 0) + amount; });
    await notify(`💰 Menambahkan *${formatCoins(amount)}* untuk ${label}.\nSaldo sekarang: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (action === 'kuranguang' || action === 'takemoney') {
    const amount = parseIntInRange(rest[0], 1, MAX_COINS);
    if (amount === null) {
      await reply(ctx, 'Format: *.panelowner kuranguang @user|self <jumlah>*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => {
      p.coins = Math.max(0, (p.coins || 0) - amount);
    });
    await notify(`💸 Mengurangi hingga *${formatCoins(amount)}* dari ${label}.\nSaldo sekarang: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (action === 'setuang' || action === 'setmoney') {
    const amount = parseIntInRange(rest[0], 0, MAX_COINS);
    if (amount === null) {
      await reply(ctx, 'Format: *.panelowner setuang @user|self <jumlah>*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => { p.coins = amount; });
    await notify(`🏦 Saldo dompet ${label} diatur ke *${formatCoins(updated.coins)}*.`);
    return true;
  }

  if (action === 'bank') {
    const amount = parseIntInRange(rest[0], 1, MAX_COINS);
    if (amount === null) {
      await reply(ctx, 'Format: *.panelowner bank @user|self <jumlah>*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => { p.bank = (p.bank || 0) + amount; });
    await notify(`🏛️ Menambahkan *${formatCoins(amount)}* ke bank ${label}.\nSaldo bank: *${formatCoins(updated.bank)}*`);
    return true;
  }

  if (action === 'transferkas' || action === 'kasgive' || action === 'ambilkas') {
    const cfg = await getOwoConfig();
    const treasury = cfg.botTreasury || 0;
    const rawAmt = String(rest[0] || '').trim().toLowerCase();
    const amount = rawAmt === 'all' ? treasury : parseIntInRange(rawAmt, 1, MAX_COINS);
    if (!amount || amount <= 0) {
      await reply(ctx, `Format: *.panelowner transferkas @user|self <jumlah|all>*\nSaldo Kas Bot: *${formatCoins(treasury)}*`);
      return true;
    }
    const res = await takeBotTreasury(amount);
    if (!res.ok) {
      await reply(ctx, `💸 Saldo Kas Pajak Bot tidak cukup!\nKas tersedia: *${formatCoins(res.current)}*.`);
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => { p.coins = (p.coins || 0) + res.taken; });
    await notify(
      `🏦 *TRANSFER KAS BOT BERHASIL!*\n• Mengirim *${formatCoins(res.taken)}* dari Kas Bot ke ${label}\n• Saldo ${label}: *${formatCoins(updated.coins)}*\n• Sisa Kas Bot: *${formatCoins(res.remaining)}*`
    );
    return true;
  }

  if (action === 'hapuspinjaman' || action === 'clearloan') {
    await updateOwoProfile(targetKey, (p) => { p.loan = null; });
    await notify(`✅ Pinjaman bank untuk ${label} telah dilunasi/dihapus.`);
    return true;
  }

  if (action === 'pet' || action === 'givepet') {
    const hasQty = rest.length >= 2 && /^\d+$/.test(rest.at(-1) || '');
    const qty = hasQty ? parseIntInRange(rest.at(-1), 1, MAX_QTY) : 1;
    const petQuery = (hasQty ? rest.slice(0, -1) : rest).join(' ');
    const animal = resolveAnimalChoice(petQuery);
    if (!animal || qty === null) {
      await reply(
        ctx,
        'Hewan tidak ditemukan atau jumlah tidak valid.\nContoh: *.panelowner pet @user naga 1* atau *.panelowner pet self legendary 2*'
      );
      return true;
    }
    await updateOwoProfile(targetKey, (p) => {
      p.zoo[animal.id] = (p.zoo[animal.id] || 0) + qty;
      markDiscovered(p, animal.id);
    });
    await notify(`🎁 Memberikan *${qty}× ${animal.emoji} ${animal.name}* (${animal.rarity}) untuk ${label}!`);
    return true;
  }

  if (action === 'setpet' || action === 'equip') {
    const animal = resolveAnimalChoice(rest.join(' '));
    if (!animal) {
      await reply(ctx, 'Format: *.panelowner setpet @user|self <nama hewan>*');
      return true;
    }
    await updateOwoProfile(targetKey, (p) => {
      if ((p.zoo[animal.id] || 0) < 1) p.zoo[animal.id] = 1;
      markDiscovered(p, animal.id);
      p.pet = animal.id;
    });
    await notify(`🐾 Pet partner *${animal.emoji} ${animal.name}* (${animal.rarity}) dipasang untuk ${label}!`);
    return true;
  }

  if (action === 'settitle') {
    const q = (rest.join(' ') || '').trim();
    if (!q) {
      const codes = TITLES.map((t) => `\`${t.id}\``).join(', ');
      await reply(ctx, `Format: *.panelowner settitle @user|self <kode|clear>*\nKode gelar: ${codes}`);
      return true;
    }
    if (q.toLowerCase() === 'clear' || q.toLowerCase() === 'hapus') {
      await updateOwoProfile(targetKey, (p) => { p.title = ''; });
      await notify(`🏅 Gelar ${label} dihapus.`);
      return true;
    }
    const found = TITLES.find((t) => t.id === q.toLowerCase() || t.name.toLowerCase() === q.toLowerCase());
    const titleName = found ? found.name : q;
    await updateOwoProfile(targetKey, (p) => { p.title = titleName; });
    await notify(`🏅 Gelar *${titleName}* dipasang untuk ${label}.`);
    return true;
  }

  if (action === 'ownerluck') {
    const minutes = parseIntInRange(rest[0], 0, MAX_MINUTES);
    if (minutes === null) {
      await reply(ctx, 'Durasi harus *0 sampai 1440 menit* (0 untuk mencabut).\nContoh: *.panelowner ownerluck self 30*');
      return true;
    }
    await updateOwoProfile(targetKey, (p) => {
      p.ownerLuckUntil = minutes === 0 ? 0 : Date.now() + minutes * 60_000;
    });
    await notify(
      minutes === 0
        ? `🌟 Owner luck untuk ${label} dicabut.`
        : `🌟 Owner luck aktif selama *${minutes} menit* untuk ${label}.`
    );
    return true;
  }

  if (action === 'win' || action === 'autowin' || action === 'win100') {
    const mode = (rest[0] || '').toLowerCase();
    if (!['on', 'off'].includes(mode)) {
      await reply(ctx, 'Format: *.panelowner win @user|self on|off*');
      return true;
    }
    const enabled = mode === 'on';
    await updateOwoProfile(targetKey, (p) => { p.autoWin = enabled; });
    await notify(`🏆 Kemenangan 100% minigame untuk ${label} sekarang *${enabled ? 'ON' : 'OFF'}*.`);
    return true;
  }

  if (action === 'buff') {
    const type = (rest[0] || '').toLowerCase();
    const minutes = parseIntInRange(rest[1], 1, MAX_MINUTES);
    const valid = new Set(['charm', 'energy', 'xp', 'elixir', 'all']);
    if (!valid.has(type) || minutes === null) {
      await reply(ctx, 'Format: *.panelowner buff @user|self <charm|energy|xp|elixir|all> <1-1440 menit>*');
      return true;
    }
    const until = Date.now() + minutes * 60_000;
    await updateOwoProfile(targetKey, (p) => {
      if (type === 'charm' || type === 'all') p.charmUntil = until;
      if (type === 'energy' || type === 'all') p.energyUntil = until;
      if (type === 'xp' || type === 'all') p.xpBoostUntil = until;
      if (type === 'elixir' || type === 'all') p.elixirUntil = until;
    });
    await notify(`✨ Buff *${type.toUpperCase()}* aktif selama *${minutes} menit* untuk ${label}.`);
    return true;
  }

  if (action === 'item') {
    const itemId = (rest[0] || '').toLowerCase();
    const qty = parseIntInRange(rest[1] ?? '1', 1, 1000);
    if (itemId !== 'shield' || qty === null) {
      await reply(ctx, 'Format: *.panelowner item @user|self shield <1-1000>*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => {
      p.items = p.items || { shield: 0 };
      p.items.shield = (p.items.shield || 0) + qty;
    });
    await notify(`🛡️ Menambahkan *${qty}× Shield* untuk ${label} (Total: *${updated.items.shield}*).`);
    return true;
  }

  if (action === 'level' || action === 'setlevel') {
    const lvl = parseIntInRange(rest[0], 1, 999);
    if (lvl === null) {
      await reply(ctx, 'Format: *.panelowner level @user|self <1-999>*');
      return true;
    }
    await updateOwoProfile(targetKey, (p) => {
      p.level = lvl;
      p.xp = 0;
    });
    await notify(`📈 Level ${label} diatur ke *Level ${lvl}*.`);
    return true;
  }

  if (action === 'xpuser' || action === 'addxp') {
    const xp = parseIntInRange(rest[0], 1, 10_000_000);
    if (xp === null) {
      await reply(ctx, 'Format: *.panelowner xpuser @user|self <jumlah>*');
      return true;
    }
    const updated = await updateOwoProfile(targetKey, (p) => {
      p.xp = (p.xp || 0) + xp;
    });
    await notify(`✨ Menambahkan *${xp.toLocaleString('id-ID')} XP* untuk ${label}.\nSekarang: *Level ${updated.level}* (${updated.xp}/${updated.level * 100} XP)`);
    return true;
  }

  if (action === 'resetcd') {
    await updateOwoProfile(targetKey, (p) => {
      p.lastHunt = 0;
      p.lastBattle = 0;
      p.lastPray = 0;
      p.lastRob = 0;
      p.lastWork = 0;
      p.lastDaily = '';
    });
    await notify(`⏱️ Semua cooldown OwO untuk ${label} telah direset.`);
    return true;
  }

  if (action === 'penjara' || action === 'jail') {
    if (targetKey === getOwoUserKey(ctx.senderJid, ctx.msg)) {
      await reply(ctx, '⚠️ Tidak dapat memenjarakan akun owner sendiri.');
      return true;
    }
    const hours = parseIntInRange(rest[0] ?? '24', 1, 720);
    if (hours === null) {
      await reply(ctx, 'Format: *.panelowner penjara @user <1-720 jam>*');
      return true;
    }
    await updateOwoProfile(targetKey, (p) => {
      p.jailedUntil = Date.now() + hours * 3_600_000;
    });
    await notify(`🚔 ${label} dipenjara selama *${hours} jam*.`);
    return true;
  }

  if (action === 'bebas' || action === 'unjail') {
    await updateOwoProfile(targetKey, (p) => { p.jailedUntil = 0; });
    await notify(`🔓 ${label} telah dibebaskan dari penjara.`);
    return true;
  }

  if (action === 'cek' || action === 'info') {
    const p = await getOwoProfile(targetKey);
    const now = Date.now();
    const totalAnimals = Object.values(p.zoo || {}).reduce((a, b) => a + b, 0);
    const petObj = p.pet && (p.zoo?.[p.pet] || 0) > 0 ? ANIMAL_MAP[p.pet] : null;
    const buffs = getRemainingBuffs(p, now);
    const jailStr = (p.jailedUntil || 0) > now ? `🚔 ${formatCooldown(p.jailedUntil - now)}` : 'Tidak';
    const loanStr = p.loan ? `${formatCoins(p.loan.totalDue)} (${formatCooldown(Math.max(1000, p.loan.dueAt - now))})` : 'Tidak ada';
    await notify(
      [
        `🔎 *INSPEKSI PROFIL — ${p.name || targetKey}*`,
        `• Key: \`${targetKey}\``,
        `• Gelar: *${p.title || '-'}*`,
        `• Dompet: *${formatCoins(p.coins)}* | Bank: *${formatCoins(p.bank || 0)}* / ${formatCoins(getBankCapacity(p.level))}`,
        `• Level: *${p.level}* (${p.xp}/${p.level * 100} XP) | Menang: *${p.wins || 0}×*`,
        `• Hewan: *${totalAnimals} ekor* (${(p.discovered || []).length} jenis) | Partner: *${petObj ? `${petObj.emoji} ${petObj.name}` : '-'}*`,
        `• Pinjaman: ${loanStr}`,
        `• Penjara: ${jailStr}`,
        `• AutoWin 100%: *${p.autoWin ? 'ON' : 'OFF'}*`,
        `• Buff: ${buffs.length ? buffs.join(' | ') : '-'}`,
      ].join('\n')
    );
    return true;
  }

  if (action === 'reset') {
    if (targetKey === getOwoUserKey(ctx.senderJid, ctx.msg)) {
      await reply(ctx, '⚠️ Untuk keamanan, panel tidak mengizinkan reset data OwO milik owner sendiri.');
      return true;
    }
    await resetOwoProfile(targetKey);
    await notify(`🧹 Data OwO untuk ${label} telah direset.`);
    return true;
  }

  return false;
}

export async function handlePanelOwner(ctx) {
  if (!isOwner(ctx.senderJid, ctx.msg)) {
    await reply(ctx, '⛔ Perintah ini hanya dapat digunakan oleh owner bot.');
    return;
  }

  const input = String(ctx.args || '').trim();
  const parts = input.split(/\s+/).filter(Boolean);
  const action = (parts[0] || '').toLowerCase();

  if (!action || action === 'help' || action === 'status') {
    await reply(ctx, buildMenu(await getOwoConfig()));
    return;
  }

  if (await handleGlobalAction(ctx, action, parts)) return;
  if (await handleTargetAction(ctx, action, parts)) return;

  await reply(ctx, buildMenu(await getOwoConfig()));
}
