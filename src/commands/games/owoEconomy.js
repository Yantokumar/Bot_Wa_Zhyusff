import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMAL_MAP,
  RARITY_ORDER,
  SHOP_ITEMS,
  SHOP_MAP,
  TITLES,
  advanceQuest,
  ensureDailyQuests,
  getOwoUserKey,
  getTopOwoProfiles,
  getUnlockedTitles,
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
    const petObj = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `💰 *DOMPET OWO — ${profile.name}*`,
          ...(profile.title ? [`• *Gelar:* 🏅 ${profile.title}`] : []),
          `• *Koin:* ${profile.coins.toLocaleString('id-ID')} 🪙`,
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
      await sock.sendMessage(remoteJid, { text: '⏳ Kamu sudah klaim *.daily* hari ini. Kembali lagi besok!' }, { quoted: msg });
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
    const found = rollAnimal({ lucky });
    const petObj = profile.pet && (profile.zoo?.[profile.pet] || 0) > 0 ? ANIMAL_MAP[profile.pet] : null;
    const bonusXp = petObj ? Math.max(2, Math.round(found.xp * 0.1)) : 0;
    const gainedXp = found.xp + bonusXp;
    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastHunt = now;
      p.zoo[found.id] = (p.zoo[found.id] || 0) + 1;
      p.xp += gainedXp;
      advanceQuest(p, 'hunt', todayStr());
    });

    const buffTag = lucky ? ' 🍀' : '';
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
      await sock.sendMessage(remoteJid, { text: '🐾 Kebun binatangmu masih kosong. Ketik *.hunt* untuk berburu!' }, { quoted: msg });
      return true;
    }
    const lines = entries.map(([id, qty]) => {
      const a = ANIMAL_MAP[id];
      return a ? `${a.emoji} *${a.name}* (${a.rarity}) ×${qty} — ${a.price} 🪙` : `${id} ×${qty}`;
    });
    await sock.sendMessage(
      remoteJid,
      { text: `🐾 *KOLEKSI HEWAN (${profile.name})*\n\n${lines.join('\n')}\n\n_Ketik *.sell all* atau *.sell <nama>* untuk menjual._` },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.sell') {
    const target = (args || '').trim().toLowerCase();
    if (!target) {
      await sock.sendMessage(remoteJid, { text: 'Contoh: *.sell all* atau *.sell ayam*' }, { quoted: msg });
      return true;
    }
    if (target === 'all') {
      let earned = 0;
      let soldCount = 0;
      for (const [id, qty] of Object.entries(profile.zoo)) {
        const a = ANIMAL_MAP[id];
        if (a && qty > 0) {
          earned += a.price * qty;
          soldCount += qty;
        }
      }
      if (soldCount === 0) {
        await sock.sendMessage(remoteJid, { text: 'Tidak ada hewan untuk dijual.' }, { quoted: msg });
        return true;
      }
      const updated = await updateOwoProfile(userKey, (p) => { p.zoo = {}; p.coins += earned; });
      await sock.sendMessage(
        remoteJid,
        { text: `💸 Menjual *${soldCount} hewan* seharga *+${earned.toLocaleString('id-ID')} 🪙*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
        { quoted: msg }
      );
      return true;
    }

    const animal = findAnimalByQuery(target);
    const qty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || qty <= 0) {
      await sock.sendMessage(remoteJid, { text: `Kamu tidak memiliki hewan *${target}* di *.zoo*.` }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: 'Contoh: *.sacrifice ayam* atau *.sacrifice all*' }, { quoted: msg });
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
        await sock.sendMessage(remoteJid, { text: 'Tidak ada hewan untuk dikorbankan.' }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: `Kamu tidak memiliki hewan *${target}* di *.zoo*.` }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: 'Format: *.fusion <nama_hewan>* (butuh 3 ekor hewan yang sama untuk naik 1 tingkat rarity)' }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: `Kamu tidak memiliki hewan *${query}* di *.zoo*.` }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: 'Item tidak ditemukan. Ketik *.shop* untuk melihat daftar item (`charm`, `shield`, `drink`).' }, { quoted: msg });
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
      await sock.sendMessage(remoteJid, { text: 'Format: *.give @user <jumlah>*\nContoh: *.give @budi 200*' }, { quoted: msg });
      return true;
    }
    if (amount > profile.coins) {
      await sock.sendMessage(remoteJid, { text: 'Saldo koinmu tidak cukup.' }, { quoted: msg });
      return true;
    }
    const targetJid = targets[0];
    const targetKey = getOwoUserKey(targetJid);
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: 'Tidak bisa transfer koin ke diri sendiri.' }, { quoted: msg });
      return true;
    }
    await updateOwoProfile(userKey, (p) => { p.coins -= amount; });
    await updateOwoProfile(targetKey, (p) => { p.coins += amount; });
    await sock.sendMessage(
      remoteJid,
      { text: `🤝 Berhasil mengirim *${amount.toLocaleString('id-ID')} 🪙* ke @${targetKey}!`, mentions: [targetJid] },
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

  if (cmd === '.topkoin') {
    const top = await getTopOwoProfiles(10);
    if (top.length === 0) {
      await sock.sendMessage(remoteJid, { text: 'Belum ada pemain OwO.' }, { quoted: msg });
      return true;
    }
    const lines = top.map((p, i) => `${i + 1}. *${p.name}* — ${p.coins.toLocaleString('id-ID')} 🪙 (Lv.${p.level})`);
    await sock.sendMessage(remoteJid, { text: `🏆 *TOP KOIN OWO*\n\n${lines.join('\n')}` }, { quoted: msg });
    return true;
  }

  return false;
}
