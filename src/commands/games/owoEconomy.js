import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMALS,
  ANIMAL_MAP,
  RARITY_ORDER,
  SHOP_ITEMS,
  SHOP_MAP,
  TITLES,
  advanceQuest,
  ensureDailyQuests,
  getBankCapacity,
  getOwoProfile,
  getTopOwoProfiles,
  getUnlockedTitles,
  markDiscovered,
  resolveOwoTargetKey,
  rollAnimal,
  rollAnimalByRarity,
  updateOwoProfile,
} from '../../utils/owoStore.js';
import { findAnimalByQuery, todayStr } from './owoShared.js';

const HUNT_COOLDOWN_MS = 10_000;
const HUNT_FAST_COOLDOWN_MS = 4_000;
const WORK_COOLDOWN_MS = 10 * 60_000;
const WORK_JOBS = [
  'Kurir Paket 📦',
  'Koki Kafe 🍳',
  'Programmer Bot 💻',
  'Barista Kopi ☕',
  'Desainer Grafis 🎨',
  'Streamer Game 🎮',
];

export async function handleOwoEconomy({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  if (cmd === '.cash' || cmd === '.dompet') {
    const needXp = profile.level * 100;
    const totalAnimals = Object.values(profile.zoo).reduce((a, b) => a + b, 0);
    const now = Date.now();
    const buffs = [];
    if ((profile.items?.shield || 0) > 0) buffs.push(`🛡️ Shield ×${profile.items.shield}`);
    if ((profile.charmUntil || 0) > now) buffs.push(`🍀 Lucky (${Math.ceil((profile.charmUntil - now) / 60_000)}m)`);
    if ((profile.energyUntil || 0) > now) buffs.push(`⚡ Energy (${Math.ceil((profile.energyUntil - now) / 60_000)}m)`);
    if ((profile.xpBoostUntil || 0) > now) buffs.push(`✨ 2×XP (${Math.ceil((profile.xpBoostUntil - now) / 60_000)}m)`);
    if ((profile.elixirUntil || 0) > now) buffs.push(`🧪 Elixir (${Math.ceil((profile.elixirUntil - now) / 60_000)}m)`);
    const petObj = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `💰 *DOMPET OWO — ${profile.name}*`,
          ...(profile.title ? [`• *Gelar:* 🏅 ${profile.title}`] : []),
          `• *Koin:* ${profile.coins.toLocaleString('id-ID')} 🪙`,
          `• *Bank:* ${(profile.bank || 0).toLocaleString('id-ID')} / ${getBankCapacity(profile.level).toLocaleString('id-ID')} 🪙`,
          `• *Level:* ${profile.level} (XP: ${profile.xp}/${needXp})`,
          `• *Streak Daily:* ${profile.streak} hari`,
          `• *Koleksi Hewan:* ${totalAnimals} ekor`,
          ...(petObj ? [`• *Partner:* ${petObj.emoji} ${petObj.name}`] : []),
          ...(buffs.length > 0 ? [`• *Item & Buff:* ${buffs.join(' | ')}`] : []),
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.daily') {
    const today = todayStr();
    if (profile.lastDaily === today) {
      await sock.sendMessage(
        remoteJid,
        { text: '⏳ *DAILY SUDAH DIKLAIM*\nKamu sudah mengambil hadiah *.daily* hari ini.\n_Kembali lagi besok untuk menjaga streak harianmu!_' },
        { quoted: msg }
      );
      return true;
    }
    const yesterday = new Date(Date.now() - 86_400_000);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const nextStreak = profile.lastDaily === yStr ? profile.streak + 1 : 1;
    const reward = 250 + Math.min(nextStreak, 10) * 50;

    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastDaily = today;
      p.streak = nextStreak;
      p.coins += reward;
      p.xp += 30;
    });

    await sock.sendMessage(
      remoteJid,
      { text: `🎁 *DAILY CLAIM!*\n+${reward.toLocaleString('id-ID')} 🪙 (Streak: *${updated.streak} hari*)\nSaldo sekarang: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.hunt' || cmd === '.berburu') {
    const now = Date.now();
    const cooldown = (profile.energyUntil || 0) > now ? HUNT_FAST_COOLDOWN_MS : HUNT_COOLDOWN_MS;
    const wait = cooldown - (now - (profile.lastHunt || 0));
    if (wait > 0) {
      await sock.sendMessage(remoteJid, { text: `⏳ Istirahat sebentar, berburu lagi dalam *${Math.ceil(wait / 1000)} detik*.` }, { quoted: msg });
      return true;
    }

    const lucky = (profile.charmUntil || 0) > now;
    const xpBoost = (profile.xpBoostUntil || 0) > now;
    const found = rollAnimal({ lucky });
    const petObj = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
    const bonusXp = petObj ? Math.max(2, Math.round(found.xp * 0.1)) : 0;
    const gainedXp = (found.xp + bonusXp) * (xpBoost ? 2 : 1);
    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastHunt = now;
      p.zoo[found.id] = (p.zoo[found.id] || 0) + 1;
      markDiscovered(p, found.id);
      p.xp += gainedXp;
      advanceQuest(p, 'hunt', todayStr());
    });

    const buffTag = `${lucky ? ' 🍀' : ''}${xpBoost ? ' ✨2×' : ''}`;
    const petTag = bonusXp > 0 ? ` (+${bonusXp} bonus ${petObj.emoji})` : '';
    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang Level *${updated.level}*!` : '';
    await sock.sendMessage(
      remoteJid,
      { text: `🏹 *BERHASIL BERBURU!${buffTag}*\nKamu menangkap *${found.emoji} ${found.name}* (*${found.rarity}*)\n+${gainedXp} XP${petTag} | Harga jual: ${found.price} 🪙${lvlNote}` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.zoo') {
    const entries = Object.entries(profile.zoo).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '🐾 *ZOO MASIH KOSONG*\nKamu belum menangkap hewan apa pun.\n_Ketik *.hunt* untuk mulai berburu hewan!_' },
        { quoted: msg }
      );
      return true;
    }
    let totalVal = 0;
    const groups = new Map();
    for (const [id, qty] of entries) {
      const a = ANIMAL_MAP[id];
      if (!a) continue;
      totalVal += a.price * qty;
      if (!groups.has(a.rarity)) groups.set(a.rarity, []);
      groups.get(a.rarity).push(`${a.emoji} *${a.name}* ×${qty} (${a.price}🪙)`);
    }
    const sections = [...RARITY_ORDER].reverse()
      .filter((r) => groups.has(r))
      .map((r) => `*【${r}】*\n${groups.get(r).join(' | ')}`);

    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `🐾 *KOLEKSI HEWAN (${profile.name})*`,
          `💰 Estimasi nilai jual: *${totalVal.toLocaleString('id-ID')} 🪙*`,
          '',
          ...sections,
          '',
          '_Jual: *.sell <nama>* | *.sell <rarity>* | *.sell all*_',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.sell') {
    const target = (args || '').trim().toLowerCase();
    if (!target) {
      await sock.sendMessage(
        remoteJid,
        { text: '💸 *CARA JUAL HEWAN (.sell)*\n• *.sell <nama>* — Jual 1 jenis hewan (contoh: *.sell ayam*)\n• *.sell <rarity>* — Jual 1 kategori (contoh: *.sell common*)\n• *.sell all* — Jual semua hewan di *.zoo*' },
        { quoted: msg }
      );
      return true;
    }
    const rarityMatch = RARITY_ORDER.find((r) => r.toLowerCase() === target);
    if (target === 'all' || rarityMatch) {
      let earned = 0;
      let soldCount = 0;
      const toRemove = [];
      for (const [id, qty] of Object.entries(profile.zoo)) {
        const a = ANIMAL_MAP[id];
        if (a && qty > 0 && (!rarityMatch || a.rarity === rarityMatch)) {
          earned += a.price * qty;
          soldCount += qty;
          toRemove.push(id);
        }
      }
      if (soldCount === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: rarityMatch ? `📭 Tidak ada hewan *${rarityMatch}* di *.zoo* milikmu untuk dijual.` : '📭 Kebun binatangmu kosong, belum ada hewan untuk dijual. Ketik *.hunt* dulu!' },
          { quoted: msg }
        );
        return true;
      }
      const updated = await updateOwoProfile(userKey, (p) => {
        for (const id of toRemove) delete p.zoo[id];
        p.coins += earned;
      });
      const label = rarityMatch ? `hewan *${rarityMatch}*` : 'semua hewan';
      await sock.sendMessage(
        remoteJid,
        { text: `💸 Menjual *${soldCount}* ${label} seharga *+${earned.toLocaleString('id-ID')} 🪙*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
        { quoted: msg }
      );
      return true;
    }

    const animal = findAnimalByQuery(target);
    const qty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || qty <= 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔍 Hewan *${target}* tidak ditemukan di *.zoo* milikmu.\n_Cek daftar hewanmu dengan mengetik *.zoo*._` },
        { quoted: msg }
      );
      return true;
    }
    const earned = animal.price * qty;
    const updated = await updateOwoProfile(userKey, (p) => { delete p.zoo[animal.id]; p.coins += earned; });
    await sock.sendMessage(
      remoteJid,
      { text: `💸 Menjual *${qty}× ${animal.emoji} ${animal.name}* seharga *+${earned.toLocaleString('id-ID')} 🪙*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.sacrifice') {
    const target = String(args || '').trim().toLowerCase();
    if (!target) {
      await sock.sendMessage(
        remoteJid,
        { text: '🔥 *SACRIFICE HEWAN (.sacrifice)*\nTukarkan hewan di *.zoo* menjadi *1.5× XP*!\nContoh: *.sacrifice ayam* atau *.sacrifice all*' },
        { quoted: msg }
      );
      return true;
    }
    const prevLevel = profile.level;
    if (target === 'all') {
      let gainedXp = 0;
      let count = 0;
      for (const [id, qty] of Object.entries(profile.zoo || {})) {
        const a = ANIMAL_MAP[id];
        if (a && qty > 0) {
          gainedXp += Math.round(a.xp * 1.5) * qty;
          count += qty;
        }
      }
      if (count === 0) {
        await sock.sendMessage(remoteJid, { text: '📭 Tidak ada hewan di *.zoo* yang bisa dikorbankan. Berburu dulu dengan *.hunt*!' }, { quoted: msg });
        return true;
      }
      const updated = await updateOwoProfile(userKey, (p) => { p.zoo = {}; p.xp += gainedXp; });
      const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang Level *${updated.level}*!` : '';
      await sock.sendMessage(remoteJid, { text: `🔥 Mengorbankan *${count} hewan* untuk *+${gainedXp.toLocaleString('id-ID')} XP*!${lvlNote}` }, { quoted: msg });
      return true;
    }

    const animal = findAnimalByQuery(target);
    const qty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || qty <= 0) {
      await sock.sendMessage(remoteJid, { text: `🔍 Hewan *${target}* tidak ada di *.zoo* milikmu. Cek koleksimu dengan *.zoo*.` }, { quoted: msg });
      return true;
    }
    const gainedXp = Math.round(animal.xp * 1.5) * qty;
    const updated = await updateOwoProfile(userKey, (p) => { delete p.zoo[animal.id]; p.xp += gainedXp; });
    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang Level *${updated.level}*!` : '';
    await sock.sendMessage(remoteJid, { text: `🔥 Mengorbankan *${qty}× ${animal.emoji} ${animal.name}* untuk *+${gainedXp.toLocaleString('id-ID')} XP*!${lvlNote}` }, { quoted: msg });
    return true;
  }

  if (cmd === '.fusion') {
    const target = String(args || '').trim().toLowerCase();
    const animal = findAnimalByQuery(target);
    if (!animal) {
      await sock.sendMessage(
        remoteJid,
        { text: '✨ *FUSION HEWAN (.fusion)*\nGabungkan *3 ekor hewan yang sama* menjadi 1 hewan acak pada rarity 1 tingkat lebih tinggi!\nContoh: *.fusion ayam*' },
        { quoted: msg }
      );
      return true;
    }
    const qty = profile.zoo[animal.id] || 0;
    if (qty < 3) {
      await sock.sendMessage(remoteJid, { text: `Butuh minimal *3× ${animal.emoji} ${animal.name}* untuk fusion (kamu punya ${qty}).` }, { quoted: msg });
      return true;
    }
    const rIdx = RARITY_ORDER.indexOf(animal.rarity);
    if (rIdx === -1 || rIdx >= RARITY_ORDER.length - 1) {
      await sock.sendMessage(remoteJid, { text: `${animal.emoji} *${animal.name}* sudah berada di rarity tertinggi (*Legendary*)!` }, { quoted: msg });
      return true;
    }
    const result = rollAnimalByRarity(RARITY_ORDER[rIdx + 1]);
    await updateOwoProfile(userKey, (p) => {
      p.zoo[animal.id] -= 3;
      if (p.zoo[animal.id] <= 0) delete p.zoo[animal.id];
      p.zoo[result.id] = (p.zoo[result.id] || 0) + 1;
      markDiscovered(p, result.id);
    });
    await sock.sendMessage(
      remoteJid,
      { text: `✨ *FUSION BERHASIL!*\n3× ${animal.emoji} ${animal.name} (*${animal.rarity}*) ➡️ 1× *${result.emoji} ${result.name}* (*${result.rarity}*)!` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.pet' || cmd === '.equip') {
    const query = String(args || '').trim();
    if (!query) {
      const cur = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
      const curText = cur ? `${cur.emoji} *${cur.name}* (+10% XP .hunt & +15% power partner)` : 'Belum ada partner';
      await sock.sendMessage(remoteJid, { text: `🐾 *PARTNER OWO*\nPartner saat ini: ${curText}\n\nGanti partner: *.pet <nama_hewan>*` }, { quoted: msg });
      return true;
    }
    const animal = findAnimalByQuery(query);
    if (!animal || (profile.zoo?.[animal.id] || 0) <= 0) {
      await sock.sendMessage(remoteJid, { text: `🔍 Kamu belum memiliki hewan *${query}* di *.zoo*. Cek koleksimu dengan *.zoo*.` }, { quoted: msg });
      return true;
    }
    await updateOwoProfile(userKey, (p) => { p.pet = animal.id; });
    await sock.sendMessage(
      remoteJid,
      { text: `🐾 ${animal.emoji} *${animal.name}* sekarang menjadi partner utamamu!\nBonus: *+10% XP .hunt* & *+15% power partner* di battle/duel/boss.` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.quest' || cmd === '.misi') {
    const today = todayStr();
    let bonusCoins = 0;
    let bonusXp = 0;
    const claimedTitles = [];
    const updated = await updateOwoProfile(userKey, (p) => {
      const dq = ensureDailyQuests(p, today);
      for (const t of dq.tasks) {
        if (t.progress >= t.target && !t.claimed) {
          t.claimed = true;
          p.coins += t.coins;
          p.xp += t.xp;
          bonusCoins += t.coins;
          bonusXp += t.xp;
          claimedTitles.push(t.title);
        }
      }
    });
    const lines = updated.dailyQuest.tasks.map((t) => {
      const status = t.claimed ? '✅ Selesai' : `${t.progress}/${t.target}`;
      return `• *${t.title}* — [${status}] (+${t.coins} 🪙, +${t.xp} XP)`;
    });
    const claimNote = claimedTitles.length > 0 ? `\n\n🎁 *Klaim Otomatis:* +${bonusCoins} 🪙 | +${bonusXp} XP!` : '';
    await sock.sendMessage(remoteJid, { text: `📜 *MISI HARIAN OWO (${today})*\n\n${lines.join('\n')}${claimNote}` }, { quoted: msg });
    return true;
  }

  if (cmd === '.shop') {
    const lines = SHOP_ITEMS.map((i) => `${i.emoji} *${i.name}* (\`${i.id}\`) — *${i.price} 🪙*\n   _${i.desc}_`);
    await sock.sendMessage(
      remoteJid,
      { text: `🛒 *TOKO ITEM OWO*\nSaldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\n\n${lines.join('\n')}\n\n_Beli dengan: *.buy <kode>* (contoh: *.buy charm*)_` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.buy' || cmd === '.beli') {
    const item = SHOP_MAP[String(args || '').trim().toLowerCase()];
    if (!item) {
      await sock.sendMessage(
        remoteJid,
        { text: '🛒 *ITEM TIDAK DITEMUKAN*\nKode item yang tersedia: `charm`, `shield`, `drink`, `xpboost`, `elixir`.\n_Ketik *.shop* untuk melihat harga & kegunaannya._' },
        { quoted: msg }
      );
      return true;
    }
    if (profile.coins < item.price) {
      await sock.sendMessage(remoteJid, { text: `Koin tidak cukup! Harga *${item.name}* adalah *${item.price} 🪙*, saldomu *${profile.coins.toLocaleString('id-ID')} 🪙*.` }, { quoted: msg });
      return true;
    }
    const now = Date.now();
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= item.price;
      if (!p.items) p.items = { shield: 0 };
      if (item.id === 'shield') p.items.shield = (p.items.shield || 0) + 1;
      if (item.id === 'charm') p.charmUntil = Math.max(p.charmUntil || 0, now) + 15 * 60_000;
      if (item.id === 'drink') p.energyUntil = Math.max(p.energyUntil || 0, now) + 10 * 60_000;
      if (item.id === 'xpboost') p.xpBoostUntil = Math.max(p.xpBoostUntil || 0, now) + 10 * 60_000;
      if (item.id === 'elixir') p.elixirUntil = Math.max(p.elixirUntil || 0, now) + 15 * 60_000;
    });
    await sock.sendMessage(
      remoteJid,
      { text: `✅ Berhasil membeli ${item.emoji} *${item.name}* seharga *${item.price} 🪙*!\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.give') {
    const targets = extractTargetUsers(msg, '');
    const amountStr = args.split(/\s+/).find((t) => /^\d+$/.test(t));
    const amount = Number(amountStr || 0);
    if (targets.length === 0 || !Number.isInteger(amount) || amount <= 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '🤝 *TRANSFER KOIN (.give)*\nFormat: *.give @user <jumlah>*\nContoh: *.give @budi 200*' },
        { quoted: msg }
      );
      return true;
    }
    if (amount > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `💸 *SALDO TIDAK CUKUP*\nSaldomu saat ini *${profile.coins.toLocaleString('id-ID')} 🪙*, kurang untuk mengirim *${amount.toLocaleString('id-ID')} 🪙*.` },
        { quoted: msg }
      );
      return true;
    }
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: '🙃 Tidak bisa mengirim koin ke akunmu sendiri!' }, { quoted: msg });
      return true;
    }
    const updatedSender = await updateOwoProfile(userKey, (p) => { p.coins -= amount; });
    const updatedTarget = await updateOwoProfile(targetKey, (p) => { p.coins += amount; });
    await sock.sendMessage(
      remoteJid,
      {
        text: `🤝 Berhasil mengirim *${amount.toLocaleString('id-ID')} 🪙* ke @${targetKey}!\n• Saldomu: *${updatedSender.coins.toLocaleString('id-ID')} 🪙*\n• Saldo @${targetKey}: *${updatedTarget.coins.toLocaleString('id-ID')} 🪙*`,
        mentions: [targetJid],
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.work' || cmd === '.kerja') {
    const now = Date.now();
    const wait = WORK_COOLDOWN_MS - (now - (profile.lastWork || 0));
    if (wait > 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `⏳ Kamu masih lelah! Bisa *.work* lagi dalam *${Math.ceil(wait / 60_000)} menit*.` },
        { quoted: msg }
      );
      return true;
    }

    const job = WORK_JOBS[Math.floor(Math.random() * WORK_JOBS.length)];
    const coinsEarned = 25 + Math.floor(Math.random() * 41);
    const xpEarned = 15 + Math.floor(Math.random() * 16);
    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastWork = now;
      p.coins += coinsEarned;
      p.xp += xpEarned;
    });

    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang Level *${updated.level}*!` : '';
    await sock.sendMessage(
      remoteJid,
      {
        text: `💼 *KERJA SAMPINGAN OWO*\nProfesi: *${job}*\nHasil: *+${coinsEarned} 🪙* | *+${xpEarned} XP*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*${lvlNote}`,
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.claimtitle' || cmd === '.title') {
    const unlocked = getUnlockedTitles(profile);
    const query = String(args || '').trim().toLowerCase();

    if (query) {
      const picked = unlocked.find((t) => t.id === query || t.name.toLowerCase() === query);
      if (!picked) {
        await sock.sendMessage(
          remoteJid,
          { text: `Gelar *${query}* belum terbuka atau tidak ditemukan. Ketik *.title* untuk melihat daftar gelar.` },
          { quoted: msg }
        );
        return true;
      }
      await updateOwoProfile(userKey, (p) => { p.title = picked.name; });
      await sock.sendMessage(remoteJid, { text: `🏅 Gelar *${picked.name}* berhasil dipasang di *.cash*!` }, { quoted: msg });
      return true;
    }

    if (cmd === '.claimtitle' && unlocked.length > 0) {
      const topTitle = unlocked[unlocked.length - 1];
      await updateOwoProfile(userKey, (p) => { p.title = topTitle.name; });
      await sock.sendMessage(
        remoteJid,
        { text: `🏅 Gelar tertinggi yang terbuka (*${topTitle.name}*) berhasil diklaim & dipasang di *.cash*!` },
        { quoted: msg }
      );
      return true;
    }

    const lines = TITLES.map((t) => {
      const open = unlocked.some((u) => u.id === t.id);
      return `${open ? '✅' : '🔒'} *${t.name}* (\`${t.id}\`) — _${t.desc}_`;
    });
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `🏅 *DAFTAR GELAR OWO*`,
          `Gelar aktif: *${profile.title || 'Belum dipasang'}*`,
          '',
          ...lines,
          '',
          '_Ketik *.claimtitle* untuk pasang gelar tertinggi, atau *.title <kode>*._',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.dex') {
    const discoveredSet = new Set([...(profile.discovered || []), ...Object.keys(profile.zoo || {}).filter((k) => (profile.zoo[k] || 0) > 0)]);
    const sections = RARITY_ORDER.map((r) => {
      const list = ANIMALS.filter((a) => a.rarity === r)
        .map((a) => (discoveredSet.has(a.id) ? `${a.emoji} ${a.name}` : '❓'))
        .join(' | ');
      return `*【${r}】*\n${list}`;
    });
    await sock.sendMessage(
      remoteJid,
      { text: `📖 *ENSIKLOPEDIA HEWAN (${discoveredSet.size}/${ANIMALS.length})*\n\n${sections.join('\n\n')}` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.profil' || cmd === '.profile') {
    const targets = extractTargetUsers(msg, '');
    const targetJid = targets[0] || null;
    const targetKey = targetJid ? await resolveOwoTargetKey({ sock, remoteJid, targetJid }) : userKey;
    const targetProfile = targetKey === userKey ? profile : await getOwoProfile(targetKey);
    const totalAnimals = Object.values(targetProfile.zoo || {}).reduce((a, b) => a + b, 0);
    const discoveredCount = new Set([...(targetProfile.discovered || []), ...Object.keys(targetProfile.zoo || {}).filter((k) => (targetProfile.zoo[k] || 0) > 0)]).size;
    const petObj = targetProfile.pet && (targetProfile.zoo?.[targetProfile.pet] || 0) > 0 ? ANIMAL_MAP[targetProfile.pet] : null;
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `🪪 *PROFIL OWO — ${targetProfile.name}*`,
          ...(targetProfile.title ? [`• *Gelar:* 🏅 ${targetProfile.title}`] : []),
          `• *Level:* ${targetProfile.level} (XP: ${targetProfile.xp}/${targetProfile.level * 100})`,
          `• *Koin:* ${targetProfile.coins.toLocaleString('id-ID')} 🪙`,
          `• *Bank:* ${(targetProfile.bank || 0).toLocaleString('id-ID')} / ${getBankCapacity(targetProfile.level).toLocaleString('id-ID')} 🪙`,
          `• *Menang Battle/Duel:* ${targetProfile.wins || 0}×`,
          `• *Koleksi Zoo:* ${totalAnimals} ekor (${discoveredCount}/${ANIMALS.length} jenis)`,
          `• *Partner:* ${petObj ? `${petObj.emoji} ${petObj.name}` : 'Belum dipasang'}`,
        ].join('\n'),
        ...(targetJid ? { mentions: [targetJid] } : {}),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.giftpet') {
    const targets = extractTargetUsers(msg, '');
    const petQuery = String(args || '').replace(/@\S+/g, '').trim();
    const animal = findAnimalByQuery(petQuery);
    if (targets.length === 0 || !animal) {
      await sock.sendMessage(
        remoteJid,
        { text: '🎁 *KIRIM HEWAN (.giftpet)*\nFormat: *.giftpet @user <nama_hewan>*\nContoh: *.giftpet @budi kucing*' },
        { quoted: msg }
      );
      return true;
    }
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: '🙃 Tidak bisa mengirim hewan ke dirimu sendiri!' }, { quoted: msg });
      return true;
    }
    if ((profile.zoo?.[animal.id] || 0) <= 0) {
      await sock.sendMessage(remoteJid, { text: `Kamu tidak memiliki ${animal.emoji} *${animal.name}* di *.zoo*.` }, { quoted: msg });
      return true;
    }
    await updateOwoProfile(userKey, (p) => {
      p.zoo[animal.id] -= 1;
      if (p.zoo[animal.id] <= 0) delete p.zoo[animal.id];
    });
    await updateOwoProfile(targetKey, (p) => {
      p.zoo[animal.id] = (p.zoo[animal.id] || 0) + 1;
      markDiscovered(p, animal.id);
    });
    await sock.sendMessage(
      remoteJid,
      { text: `🎁 Berhasil mengirim 1× ${animal.emoji} *${animal.name}* ke @${targetKey}!`, mentions: [targetJid] },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.bank') {
    const cap = getBankCapacity(profile.level);
    const bankBal = profile.bank || 0;
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `🏦 *BRANKAS BANK OWO — ${profile.name}*`,
          `• *Saldo Bank:* ${bankBal.toLocaleString('id-ID')} / ${cap.toLocaleString('id-ID')} 🪙 (Aman dari .rob)`,
          `• *Dompet:* ${profile.coins.toLocaleString('id-ID')} 🪙`,
          `• *Kapasitas Level ${profile.level}:* +500 🪙 tiap naik level`,
          '',
          '_Setor: *.deposit <jumlah|all>* | Tarik: *.withdraw <jumlah|all>*_',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.deposit' || cmd === '.dep') {
    const cap = getBankCapacity(profile.level);
    const bankBal = profile.bank || 0;
    const space = Math.max(0, cap - bankBal);
    const raw = String(args || '').trim().toLowerCase();

    if (!raw) {
      await sock.sendMessage(
        remoteJid,
        { text: `🏦 *SETOR KE BANK (.deposit)*\nFormat: *.deposit <jumlah|all>*\nRuang tersisa: *${space.toLocaleString('id-ID')} 🪙* | Dompet: *${profile.coins.toLocaleString('id-ID')} 🪙*` },
        { quoted: msg }
      );
      return true;
    }

    if (space <= 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `🏦 *BRANKAS PENUH!* (${bankBal.toLocaleString('id-ID')}/${cap.toLocaleString('id-ID')} 🪙)\n_Naikkan levelmu untuk menambah kapasitas bank (+500 🪙/level)._` },
        { quoted: msg }
      );
      return true;
    }

    const reqAmount = raw === 'all' ? Math.min(profile.coins, space) : Number(raw);
    if (!Number.isInteger(reqAmount) || reqAmount <= 0) {
      await sock.sendMessage(remoteJid, { text: '⚠️ Masukkan jumlah koin yang valid atau ketik *.deposit all*.' }, { quoted: msg });
      return true;
    }
    if (reqAmount > profile.coins) {
      await sock.sendMessage(remoteJid, { text: `💸 Saldo dompetmu tidak cukup (*${profile.coins.toLocaleString('id-ID')} 🪙*).` }, { quoted: msg });
      return true;
    }
    if (reqAmount > space) {
      await sock.sendMessage(
        remoteJid,
        { text: `🏦 Kapasitas bank tidak cukup! Ruang tersisa hanya *${space.toLocaleString('id-ID')} 🪙*.` },
        { quoted: msg }
      );
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= reqAmount;
      p.bank = (p.bank || 0) + reqAmount;
    });
    await sock.sendMessage(
      remoteJid,
      {
        text: `🏦 *SETOR BERHASIL!*\nMenyimpan *+${reqAmount.toLocaleString('id-ID')} 🪙* ke bank.\n• Saldo Bank: *${updated.bank.toLocaleString('id-ID')} / ${cap.toLocaleString('id-ID')} 🪙*\n• Dompet: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.withdraw' || cmd === '.wd') {
    const bankBal = profile.bank || 0;
    const raw = String(args || '').trim().toLowerCase();

    if (!raw) {
      await sock.sendMessage(
        remoteJid,
        { text: `🏦 *TARIK DARI BANK (.withdraw)*\nFormat: *.withdraw <jumlah|all>*\nSaldo Bank: *${bankBal.toLocaleString('id-ID')} 🪙*` },
        { quoted: msg }
      );
      return true;
    }

    const amount = raw === 'all' ? bankBal : Number(raw);
    if (!Number.isInteger(amount) || amount <= 0) {
      await sock.sendMessage(remoteJid, { text: '⚠️ Masukkan jumlah koin yang valid atau ketik *.withdraw all*.' }, { quoted: msg });
      return true;
    }
    if (amount > bankBal) {
      await sock.sendMessage(remoteJid, { text: `🏦 Saldo bankmu tidak cukup (*${bankBal.toLocaleString('id-ID')} 🪙*).` }, { quoted: msg });
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.bank = Math.max(0, (p.bank || 0) - amount);
      p.coins += amount;
    });
    await sock.sendMessage(
      remoteJid,
      {
        text: `🏦 *PENARIKAN BERHASIL!*\nMenarik *+${amount.toLocaleString('id-ID')} 🪙* ke dompet.\n• Saldo Bank: *${updated.bank.toLocaleString('id-ID')} 🪙*\n• Dompet: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.topkoin') {
    const top = await getTopOwoProfiles(10);
    if (top.length === 0) {
      await sock.sendMessage(remoteJid, { text: '🏆 *TOP KOIN OWO*\nBelum ada pemain yang terdaftar. Ketik *.hunt* atau *.daily* untuk mulai bermain!' }, { quoted: msg });
      return true;
    }
    const lines = top.map((p, i) => {
      const total = p.coins + (p.bank || 0);
      return `${i + 1}. *${p.name}* — ${total.toLocaleString('id-ID')} 🪙 (Lv.${p.level})`;
    });
    await sock.sendMessage(remoteJid, { text: `🏆 *TOP KOIN OWO*\n\n${lines.join('\n')}` }, { quoted: msg });
    return true;
  }

  return false;
}
