import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMALS,
  ANIMAL_MAP,
  RARITY_ORDER,
  TITLES,
  advanceQuest,
  ensureDailyQuests,
  getActiveBuffs,
  getOwoConfig,
  getPetBuff,
  getUnlockedTitles,
  isVip,
  markDiscovered,
  resolveOwoTargetKey,
  rollAnimal,
  rollAnimalByRarity,
  updateOwoProfile,
} from '../../utils/owoStore.js';
import { renderHuntCard } from './owoCard.js';
import {
  findAnimalByQuery,
  formatCoins,
  formatCooldown,
  progressBar,
  rarityBadge,
  reply,
  todayStr,
} from './owoShared.js';

const HUNT_COOLDOWN_MS = 10_000;
const HUNT_FAST_COOLDOWN_MS = 4_000;

export async function handleOwoZoo({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  if (cmd === '.hunt' || cmd === '.berburu') {
    const now = Date.now();
    const owoConfig = await getOwoConfig();
    const titleBuff = getActiveBuffs(profile);
    const baseCd = owoConfig.huntCooldownMs || HUNT_COOLDOWN_MS;
    const vipCd = isVip(profile, now) ? Math.round(baseCd * 0.6) : baseCd;
    const cooldown = (profile.energyUntil || 0) > now ? Math.min(HUNT_FAST_COOLDOWN_MS, vipCd) : Math.max(2000, vipCd - (titleBuff.huntCd || 0));
    const wait = cooldown - (now - (profile.lastHunt || 0));
    if (wait > 0) {
      await reply(sock, remoteJid, msg, `⏳ *ISTIRAHAT SEBENTAR*\nKamu bisa berburu lagi dalam *${formatCooldown(wait)}*.`);
      return true;
    }

    const lucky = (profile.charmUntil || 0) > now;
    const ownerLucky = Boolean(owoConfig.globalLuck) || (profile.ownerLuckUntil || 0) > now;
    const xpBoost = (profile.xpBoostUntil || 0) > now;
    const found = rollAnimal({ lucky, ownerLucky });
    const petBuff = getPetBuff(profile);
    const petObj = petBuff?.pet || null;
    const bonusXp = petBuff ? Math.max(2, Math.round(found.xp * (petBuff.huntXpPct / 100))) : 0;
    let gainedXp = (found.xp + bonusXp) * (xpBoost ? 2 : 1) * (owoConfig.xpMultiplier || 1);
    if (titleBuff.xp) gainedXp = Math.round(gainedXp * titleBuff.xp);
    const prevQty = profile.zoo?.[found.id] || 0;
    const isNew = !(profile.discovered || []).includes(found.id) && prevQty === 0;
    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastHunt = now;
      p.zoo[found.id] = (p.zoo[found.id] || 0) + 1;
      markDiscovered(p, found.id);
      p.xp += gainedXp;
      advanceQuest(p, 'hunt', todayStr());
    });

    const buffTag = `${ownerLucky ? ' 🌟' : lucky ? ' 🍀' : ''}${xpBoost ? ' ✨2×' : ''}`;
    const petTag = bonusXp > 0 ? ` (+${bonusXp} bonus ${petObj.emoji})` : '';
    const needXp = updated.level * 100;
    const lines = [
      `🏹 *BERHASIL BERBURU!${buffTag}*`,
      `Kamu menangkap *${found.emoji} ${found.name}*${isNew ? ' 🆕' : ''}`,
      `• Rarity: *${rarityBadge(found.rarity)}*`,
      `• Nilai Jual: *${formatCoins(found.price)}* | Power: *${found.power}*`,
      `• XP: *+${gainedXp} XP*${petTag} ${progressBar(updated.xp, needXp)}`,
    ];
    if (updated.level > prevLevel) lines.push('', `🎉 *LEVEL UP!* Sekarang *Level ${updated.level}*!`);
    const caption = lines.join('\n');
    try {
      const cardImg = await renderHuntCard(found, {
        gainedXp,
        isNew,
        qty: updated.zoo[found.id] || 1,
      });
      await sock.sendMessage(remoteJid, { image: cardImg, caption }, { quoted: msg });
    } catch {
      await reply(sock, remoteJid, msg, caption);
    }
    return true;
  }

  if (cmd === '.zoo') {
    const entries = Object.entries(profile.zoo || {}).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      await reply(sock, remoteJid, msg, '🐾 *ZOO MASIH KOSONG*\nKamu belum menangkap hewan apa pun.\n_Ketik *.hunt* untuk mulai berburu hewan!_');
      return true;
    }

    let totalVal = 0;
    let totalCount = 0;
    const groups = new Map();
    for (const [id, qty] of entries) {
      const a = ANIMAL_MAP[id];
      if (!a) continue;
      totalVal += a.price * qty;
      totalCount += qty;
      if (!groups.has(a.rarity)) groups.set(a.rarity, []);
      groups.get(a.rarity).push(`${a.emoji} *${a.name}* ×${qty}`);
    }
    const sections = [...RARITY_ORDER].reverse()
      .filter((r) => groups.has(r))
      .map((r) => `*【${rarityBadge(r)}】*\n${groups.get(r).join(' | ')}`);

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🐾 *KOLEKSI HEWAN — ${profile.name}*`,
        `📦 Total: *${totalCount} ekor* | 💰 Estimasi Jual: *${formatCoins(totalVal)}*`,
        '',
        ...sections,
        '',
        '_Jual: *.sell <nama>* | *.sell <rarity>* | *.sell all*_',
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.sell') {
    const rawArgs = String(args || '').trim();
    const target = rawArgs.toLowerCase();
    if (!target) {
      await reply(
        sock,
        remoteJid,
        msg,
        '💸 *CARA JUAL HEWAN (.sell)*\n• *.sell <nama> [jumlah]* — Jual satuan/sebagian atau semua jenis hewan (contoh: *.sell ayam 1* atau *.sell ayam*)\n• *.sell <rarity>* — Jual 1 kategori (contoh: *.sell common*)\n• *.sell all* — Jual semua hewan di *.zoo*'
      );
      return true;
    }
    const rarityMatch = RARITY_ORDER.find((r) => r.toLowerCase() === target);
    if (target === 'all' || rarityMatch) {
      let earned = 0;
      let soldCount = 0;
      const toRemove = [];
      for (const [id, qty] of Object.entries(profile.zoo || {})) {
        const a = ANIMAL_MAP[id];
        if (a && qty > 0 && (!rarityMatch || a.rarity === rarityMatch)) {
          let price = a.price;
          const titleBuff = getActiveBuffs(profile);
          if (titleBuff.sell) price = Math.round(price * titleBuff.sell);
          earned += price * qty;
          soldCount += qty;
          toRemove.push(id);
        }
      }
      if (soldCount === 0) {
        await reply(sock, remoteJid, msg, rarityMatch ? `📭 Tidak ada hewan *${rarityMatch}* di *.zoo* milikmu untuk dijual.` : '📭 Kebun binatangmu kosong, belum ada hewan untuk dijual. Ketik *.hunt* dulu!');
        return true;
      }
      const updated = await updateOwoProfile(userKey, (p) => {
        for (const id of toRemove) delete p.zoo[id];
        p.coins += earned;
      });
      const label = rarityMatch ? `hewan *${rarityMatch}*` : 'semua hewan';
      await reply(sock, remoteJid, msg, `💸 *PENJUALAN BERHASIL!*\nMenjual *${soldCount}* ${label} seharga *+${formatCoins(earned)}*\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
      return true;
    }

    const tokens = rawArgs.split(/\s+/).filter(Boolean);
    const lastToken = tokens.at(-1) || '';
    const hasQtyToken = tokens.length >= 2 && /^-?\d+$/.test(lastToken);
    const animalQuery = (hasQtyToken ? tokens.slice(0, -1) : tokens).join(' ');
    const animal = findAnimalByQuery(animalQuery);
    const ownedQty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || ownedQty <= 0) {
      await reply(sock, remoteJid, msg, `🔍 Hewan *${animalQuery || target}* tidak ditemukan di *.zoo* milikmu.\n_Cek daftar hewanmu dengan mengetik *.zoo*._`);
      return true;
    }

    const sellQty = hasQtyToken ? Number(lastToken) : ownedQty;
    if (!Number.isSafeInteger(sellQty) || sellQty <= 0) {
      await reply(sock, remoteJid, msg, '❌ Jumlah jual harus bilangan bulat minimal *1*. Contoh: *.sell ayam 1*');
      return true;
    }
    if (sellQty > ownedQty) {
      await reply(sock, remoteJid, msg, `📦 Kamu hanya memiliki *${ownedQty}× ${animal.emoji} ${animal.name}* di *.zoo*.\nContoh: *.sell ${animal.id} ${ownedQty}*`);
      return true;
    }

    let unitPrice = animal.price;
    const titleBuff = getActiveBuffs(profile);
    if (titleBuff.sell) unitPrice = Math.round(unitPrice * titleBuff.sell);
    const earned = unitPrice * sellQty;
    const remainingQty = ownedQty - sellQty;
    const updated = await updateOwoProfile(userKey, (p) => {
      if (remainingQty > 0) p.zoo[animal.id] = remainingQty;
      else delete p.zoo[animal.id];
      p.coins += earned;
    });
    const remNote = remainingQty > 0 ? ` (Sisa: *${remainingQty}×*)` : '';
    await reply(sock, remoteJid, msg, `💸 *PENJUALAN BERHASIL!*\nMenjual *${sellQty}× ${animal.emoji} ${animal.name}*${remNote} seharga *+${formatCoins(earned)}*\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (cmd === '.sacrifice') {
    const target = String(args || '').trim().toLowerCase();
    if (!target) {
      await reply(sock, remoteJid, msg, '🔥 *SACRIFICE HEWAN (.sacrifice)*\nTukarkan hewan di *.zoo* menjadi *1.5× XP*!\nContoh: *.sacrifice ayam* atau *.sacrifice all*');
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
        await reply(sock, remoteJid, msg, '📭 Tidak ada hewan di *.zoo* yang bisa dikorbankan. Berburu dulu dengan *.hunt*!');
        return true;
      }
      const updated = await updateOwoProfile(userKey, (p) => { p.zoo = {}; p.xp += gainedXp; });
      const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang *Level ${updated.level}*!` : '';
      await reply(sock, remoteJid, msg, `🔥 *SACRIFICE SELESAI!*\nMengorbankan *${count} hewan* untuk *+${gainedXp.toLocaleString('id-ID')} XP*!${lvlNote}`);
      return true;
    }

    const animal = findAnimalByQuery(target);
    const qty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || qty <= 0) {
      await reply(sock, remoteJid, msg, `🔍 Hewan *${target}* tidak ada di *.zoo* milikmu. Cek koleksimu dengan *.zoo*.`);
      return true;
    }
    const gainedXp = Math.round(animal.xp * 1.5) * qty;
    const updated = await updateOwoProfile(userKey, (p) => { delete p.zoo[animal.id]; p.xp += gainedXp; });
    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang *Level ${updated.level}*!` : '';
    await reply(sock, remoteJid, msg, `🔥 *SACRIFICE SELESAI!*\nMengorbankan *${qty}× ${animal.emoji} ${animal.name}* untuk *+${gainedXp.toLocaleString('id-ID')} XP*!${lvlNote}`);
    return true;
  }

  if (cmd === '.fusion') {
    const target = String(args || '').trim().toLowerCase();
    const animal = findAnimalByQuery(target);
    if (!animal) {
      await reply(sock, remoteJid, msg, '✨ *FUSION HEWAN (.fusion)*\nGabungkan *3 ekor hewan yang sama* menjadi 1 hewan acak pada rarity 1 tingkat lebih tinggi!\nContoh: *.fusion ayam*');
      return true;
    }
    const qty = profile.zoo[animal.id] || 0;
    if (qty < 3) {
      await reply(sock, remoteJid, msg, `✨ *FUSION BELUM CUKUP*\nButuh minimal *3× ${animal.emoji} ${animal.name}* untuk fusion (kamu punya *${qty} ekor*).`);
      return true;
    }
    const rIdx = RARITY_ORDER.indexOf(animal.rarity);
    if (rIdx === -1 || animal.rarity === 'Legendary' || animal.rarity === 'Secret') {
      await reply(sock, remoteJid, msg, `👑 ${animal.emoji} *${animal.name}* tidak bisa difusi lagi! Rarity *${rarityBadge(animal.rarity)}* adalah tingkat tertinggi atau eksklusif.`);
      return true;
    }
    const result = rollAnimalByRarity(RARITY_ORDER[rIdx + 1]);
    await updateOwoProfile(userKey, (p) => {
      p.zoo[animal.id] -= 3;
      if (p.zoo[animal.id] <= 0) delete p.zoo[animal.id];
      p.zoo[result.id] = (p.zoo[result.id] || 0) + 1;
      markDiscovered(p, result.id);
    });
    await reply(sock, remoteJid, msg, `✨ *FUSION BERHASIL!*\n3× ${animal.emoji} ${animal.name} (*${animal.rarity}*)\n➡️ 1× *${result.emoji} ${result.name}* (*${rarityBadge(result.rarity)}*)!`);
    return true;
  }

  if (cmd === '.pet' || cmd === '.equip') {
    const query = String(args || '').trim();
    if (!query) {
      const petBuff = getPetBuff(profile);
      const curText = petBuff
        ? `${petBuff.pet.emoji} *${petBuff.pet.name}* (${rarityBadge(petBuff.pet.rarity)})\n   Buff: _${petBuff.desc}_`
        : 'Belum ada partner';
      await reply(sock, remoteJid, msg, `🐾 *PARTNER OWO*\nPartner saat ini: ${curText}\n\n_Ganti partner dengan: *.pet <nama_hewan>*_`);
      return true;
    }
    const animal = findAnimalByQuery(query);
    if (!animal || (profile.zoo?.[animal.id] || 0) <= 0) {
      await reply(sock, remoteJid, msg, `🔍 Kamu belum memiliki hewan *${query}* di *.zoo*. Cek koleksimu dengan *.zoo*.`);
      return true;
    }
    await updateOwoProfile(userKey, (p) => { p.pet = animal.id; });
    const newBuff = getPetBuff({ ...profile, pet: animal.id });
    await reply(sock, remoteJid, msg, `🐾 *PARTNER DIPASANG!*\n${animal.emoji} *${animal.name}* (${rarityBadge(animal.rarity)}) sekarang menemanimu!\n• Bonus: *${newBuff?.desc || '-'}*`);
    return true;
  }

  if (cmd === '.dex') {
    const discoveredSet = new Set([...(profile.discovered || []), ...Object.keys(profile.zoo || {}).filter((k) => (profile.zoo[k] || 0) > 0)]);
    const pct = Math.round((discoveredSet.size / ANIMALS.length) * 100);
    const sections = RARITY_ORDER.map((r) => {
      const list = ANIMALS.filter((a) => a.rarity === r)
        .map((a) => (discoveredSet.has(a.id) ? `${a.emoji} ${a.name}` : '❓'))
        .join(' | ');
      return `*【${rarityBadge(r)}】*\n${list}`;
    });
    await reply(
      sock,
      remoteJid,
      msg,
      `📖 *ENSIKLOPEDIA HEWAN*\nProgres: ${progressBar(discoveredSet.size, ANIMALS.length, 10)} *${discoveredSet.size}/${ANIMALS.length}* (${pct}%)\n\n${sections.join('\n\n')}`
    );
    return true;
  }

  if (cmd === '.giftpet') {
    const targets = extractTargetUsers(msg, '');
    const petQuery = String(args || '').replace(/@\S+/g, '').trim();
    const animal = findAnimalByQuery(petQuery);
    if (targets.length === 0 || !animal) {
      await reply(sock, remoteJid, msg, '🎁 *KIRIM HEWAN (.giftpet)*\nFormat: *.giftpet @user <nama_hewan>*\nContoh: *.giftpet @budi kucing*');
      return true;
    }
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await reply(sock, remoteJid, msg, '🙃 Tidak bisa mengirim hewan ke dirimu sendiri!');
      return true;
    }
    if ((profile.zoo?.[animal.id] || 0) <= 0) {
      await reply(sock, remoteJid, msg, `🔍 Kamu tidak memiliki ${animal.emoji} *${animal.name}* di *.zoo*.`);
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
    await reply(sock, remoteJid, msg, `🎁 *HEWAN TERKIRIM!*\n1× ${animal.emoji} *${animal.name}* berhasil dikirim ke @${targetKey}!`, { mentions: [targetJid] });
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
      const bar = progressBar(t.progress, t.target, 6);
      const status = t.claimed ? '✅ Selesai' : `${t.progress}/${t.target}`;
      return `• *${t.title}*\n  ${bar} [${status}] (+${t.coins} 🪙, +${t.xp} XP)`;
    });
    const claimNote = claimedTitles.length > 0 ? `\n\n🎁 *Klaim Otomatis:* +${formatCoins(bonusCoins)} | +${bonusXp} XP!` : '';
    await reply(sock, remoteJid, msg, `📜 *MISI HARIAN OWO (${today})*\n\n${lines.join('\n')}${claimNote}`);
    return true;
  }

  if (cmd === '.claimtitle' || cmd === '.title') {
    const unlocked = getUnlockedTitles(profile);
    const query = String(args || '').trim().toLowerCase();

    if (query) {
      const picked = unlocked.find((t) => t.id === query || t.name.toLowerCase() === query);
      if (!picked) {
        await reply(sock, remoteJid, msg, `🔒 Gelar *${query}* belum terbuka atau tidak ditemukan.\n_Ketik *.title* untuk melihat daftar & syarat gelar._`);
        return true;
      }
      await updateOwoProfile(userKey, (p) => { p.title = picked.name; });
      await reply(sock, remoteJid, msg, `🏅 *GELAR DIPASANG!*\nGelar *${picked.name}* kini tampil di *.cash* dan *.profil*!`);
      return true;
    }

    if (cmd === '.claimtitle' && unlocked.length > 0) {
      const topTitle = unlocked[unlocked.length - 1];
      await updateOwoProfile(userKey, (p) => { p.title = topTitle.name; });
      await reply(sock, remoteJid, msg, `🏅 *GELAR DIKLAIM!*\nGelar tertinggi yang terbuka (*${topTitle.name}*) berhasil dipasang di *.cash*!`);
      return true;
    }

    const lines = TITLES.map((t) => {
      const open = unlocked.some((u) => u.id === t.id);
      const buffText = t.buff ? `\n    _Buff: ${Object.entries(t.buff).map(([k, v]) => `${k}:${v}`).join(', ')}_` : '';
      return `${open ? '✅' : '🔒'} *${t.name}* (\`${t.id}\`) — _${t.desc}_${buffText}`;
    });
    await reply(
      sock,
      remoteJid,
      msg,
      `🏅 *DAFTAR GELAR OWO*\nGelar aktif: *${profile.title || 'Belum dipasang'}*\n\n${lines.join('\n')}\n\n_Ketik *.claimtitle* untuk pasang gelar tertinggi, atau *.title <kode>*._`
    );
    return true;
  }

  return false;
}
