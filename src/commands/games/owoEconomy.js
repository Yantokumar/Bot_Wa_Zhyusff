import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMALS,
  ANIMAL_MAP,
  LOAN_PLANS,
  SHOP_ITEMS,
  SHOP_MAP,
  SULTAN_ITEMS,
  SULTAN_MAP,
  SULTAN_MIN_BALANCE,
  SULTAN_VAULT_MAX_LEVEL,
  addBotTreasury,
  collectDailyWealthTax,
  getActiveBuffs,
  getBankCapacity,
  getLoanLimit,
  getOwoProfile,
  getPetBuff,
  getTopOwoProfiles,
  isVip,
  markDiscovered,
  resolveOwoTargetKey,
  rollAnimalByRarity,
  updateOwoProfile,
} from '../../utils/owoStore.js';
import { renderProfileCard } from './owoCard.js';
import {
  formatCoins,
  formatCooldown,
  getRemainingBuffs,
  progressBar,
  reply,
  todayStr,
} from './owoShared.js';

const WORK_COOLDOWN_MS = 10 * 60_000;
const WORK_JOBS = [
  'Kurir Paket 📦',
  'Koki Kafe 🍳',
  'Programmer Bot 💻',
  'Barista Kopi ☕',
  'Desainer Grafis 🎨',
  'Streamer Game 🎮',
];

function buildProfileCard(p, heading) {
  const needXp = p.level * 100;
  const cap = getBankCapacity(p);
  const totalAnimals = Object.values(p.zoo || {}).reduce((a, b) => a + b, 0);
  const discoveredCount = new Set([
    ...(p.discovered || []),
    ...Object.keys(p.zoo || {}).filter((k) => (p.zoo[k] || 0) > 0),
  ]).size;
  const petObj = p.pet && (p.zoo?.[p.pet] || 0) > 0 ? ANIMAL_MAP[p.pet] : null;
  const buffs = getRemainingBuffs(p);
  const vipBadge = isVip(p) ? ' 💎 VIP' : '';

  return [
    `${heading}${vipBadge}`,
    ...(p.title ? [`• *Gelar:* 🏅 ${p.title}`] : []),
    `• *Dompet:* ${formatCoins(p.coins)}`,
    `• *Bank:* ${formatCoins(p.bank || 0)} / ${formatCoins(cap)}`,
    ...(p.loan ? [`• *Pinjaman:* ${formatCoins(p.loan.totalDue)} (Jatuh tempo: ${formatCooldown(Math.max(1000, p.loan.dueAt - Date.now()))})`] : []),
    `• *Level ${p.level}:* ${progressBar(p.xp, needXp)} ${p.xp}/${needXp} XP`,
    `• *Menang Duel/Battle:* ${p.wins || 0}× | *Streak:* ${p.streak} hari`,
    `• *Koleksi:* ${totalAnimals} ekor (${discoveredCount}/${ANIMALS.length} jenis)`,
    `• *Partner:* ${petObj ? `${petObj.emoji} ${petObj.name}` : 'Belum dipasang'}`,
    ...((p.sultanShards || 0) > 0 ? [`• *Sultan Shard:* 🎫 ${p.sultanShards}/5`] : []),
    ...(buffs.length > 0 ? [`• *Item & Buff:* ${buffs.join(' | ')}`] : []),
  ].join('\n');
}

export async function handleOwoEconomy({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  if (cmd === '.cash' || cmd === '.dompet') {
    await reply(sock, remoteJid, msg, buildProfileCard(profile, `💰 *DOMPET OWO — ${profile.name}*`));
    return true;
  }

  if (cmd === '.profil' || cmd === '.profile') {
    const targets = extractTargetUsers(msg, '');
    const targetJid = targets[0] || null;
    const targetKey = targetJid ? await resolveOwoTargetKey({ sock, remoteJid, targetJid }) : userKey;
    const targetProfile = targetKey === userKey ? profile : await getOwoProfile(targetKey);
    const caption = buildProfileCard(targetProfile, `🪪 *PROFIL OWO — ${targetProfile.name}*`);
    const extra = targetJid ? { mentions: [targetJid] } : {};
    try {
      const cardImg = await renderProfileCard(targetProfile);
      await sock.sendMessage(remoteJid, { image: cardImg, caption, ...extra }, { quoted: msg });
    } catch {
      await reply(sock, remoteJid, msg, caption, extra);
    }
    return true;
  }

  if (cmd === '.daily') {
    const today = todayStr();
    if (profile.lastDaily === today) {
      await reply(sock, remoteJid, msg, '⏳ *DAILY SUDAH DIKLAIM*\nKamu sudah mengambil hadiah *.daily* hari ini.\n_Kembali lagi besok untuk menjaga streak harianmu!_');
      return true;
    }
    const yesterday = new Date(Date.now() - 86_400_000);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    const nextStreak = profile.lastDaily === yStr ? profile.streak + 1 : 1;
    let reward = 2500 + Math.min(nextStreak, 10) * 500;

    const titleBuff = getActiveBuffs(profile);
    if (titleBuff.work) reward = Math.round(reward * titleBuff.work);

    let wealthTaxPaid = 0;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastDaily = today;
      p.streak = nextStreak;
      p.coins += reward;
      p.xp += 30;
      wealthTaxPaid = collectDailyWealthTax(p, today);
    });
    if (wealthTaxPaid > 0) await addBotTreasury(wealthTaxPaid);

    const taxLine = wealthTaxPaid > 0 ? `\n• 🏛️ Pajak Kekayaan (>50 jt): *-${formatCoins(wealthTaxPaid)}*` : '';
    await reply(
      sock,
      remoteJid,
      msg,
      `🎁 *DAILY CLAIM!*\n• Hadiah: *+${formatCoins(reward)}* & *+30 XP*\n• Streak: *${updated.streak} hari* 🔥${taxLine}\n• Saldo Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  if (cmd === '.work' || cmd === '.kerja') {
    const now = Date.now();
    const workCd = isVip(profile, now) ? 5 * 60_000 : WORK_COOLDOWN_MS;
    const wait = workCd - (now - (profile.lastWork || 0));
    if (wait > 0) {
      await reply(sock, remoteJid, msg, `⏳ *MASIH LELAH*\nIstirahat dulu, kamu bisa *.work* lagi dalam *${formatCooldown(wait)}*.`);
      return true;
    }

    const job = WORK_JOBS[Math.floor(Math.random() * WORK_JOBS.length)];
    let coinsEarned = 600 + Math.floor(Math.random() * 601) + (profile.level || 1) * 100;
    let xpEarned = 15 + Math.floor(Math.random() * 16);

    const titleBuff = getActiveBuffs(profile);
    const petBuff = getPetBuff(profile);
    if (petBuff) coinsEarned = Math.round(coinsEarned * (1 + petBuff.workCoinsPct / 100));
    if (titleBuff.work) coinsEarned = Math.round(coinsEarned * titleBuff.work);
    if (titleBuff.xp) xpEarned = Math.round(xpEarned * titleBuff.xp);

    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastWork = now;
      p.coins += coinsEarned;
      p.xp += xpEarned;
    });

    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang *Level ${updated.level}*!` : '';
    await reply(
      sock,
      remoteJid,
      msg,
      `💼 *KERJA SAMPINGAN OWO*\n• Profesi: *${job}*\n• Gaji: *+${formatCoins(coinsEarned)}* | *+${xpEarned} XP*\n• Saldo Dompet: *${formatCoins(updated.coins)}*${lvlNote}`
    );
    return true;
  }

  if (cmd === '.bank') {
    const cap = getBankCapacity(profile);
    const loanLim = getLoanLimit(profile.level);
    const bankBal = profile.bank || 0;
    const loanLine = profile.loan
      ? `• *Hutang Aktif:* *${formatCoins(profile.loan.totalDue)}* (Tempo: *${formatCooldown(Math.max(1000, profile.loan.dueAt - Date.now()))}*)`
      : `• *Limit Pinjaman (Lv.${profile.level}):* *${formatCoins(loanLim)}*`;
    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🏦 *BRANKAS BANK OWO — ${profile.name}*`,
        `• *Saldo Bank:* ${progressBar(bankBal, cap)} *${formatCoins(bankBal)}* / ${formatCoins(cap)}`,
        `• *Dompet:* *${formatCoins(profile.coins)}*`,
        loanLine,
        `• *Proteksi:* Aman 100% dari *.rob @user*`,
        '',
        '_Setor: *.deposit <jumlah|all>* | Tarik: *.withdraw <jumlah|all>*_',
        '_Pinjam: *.pinjam* | Bayar: *.bayar*_',
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.deposit' || cmd === '.dep') {
    const cap = getBankCapacity(profile);
    const bankBal = profile.bank || 0;
    const space = Math.max(0, cap - bankBal);
    const raw = String(args || '').trim().toLowerCase();

    if (!raw) {
      await reply(sock, remoteJid, msg, `🏦 *SETOR KE BANK (.deposit)*\nFormat: *.deposit <jumlah|all>*\nRuang tersisa: *${formatCoins(space)}* | Dompet: *${formatCoins(profile.coins)}*`);
      return true;
    }
    if (space <= 0) {
      await reply(sock, remoteJid, msg, `🏦 *BRANKAS PENUH!* (${formatCoins(bankBal)}/${formatCoins(cap)})\n_Naikkan levelmu untuk menambah kapasitas bank (+50.000 🪙/level)._`);
      return true;
    }

    const reqAmount = raw === 'all' ? Math.min(profile.coins, space) : Number(raw);
    if (!Number.isInteger(reqAmount) || reqAmount <= 0) {
      await reply(sock, remoteJid, msg, '⚠️ Masukkan jumlah koin yang valid atau ketik *.deposit all*.');
      return true;
    }
    if (reqAmount > profile.coins) {
      await reply(sock, remoteJid, msg, `💸 Saldo dompetmu tidak cukup (*${formatCoins(profile.coins)}*).`);
      return true;
    }
    if (reqAmount > space) {
      await reply(sock, remoteJid, msg, `🏦 Kapasitas bank tidak cukup! Ruang tersisa hanya *${formatCoins(space)}*.`);
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= reqAmount;
      p.bank = (p.bank || 0) + reqAmount;
    });
    await reply(
      sock,
      remoteJid,
      msg,
      `🏦 *SETOR BERHASIL!*\nMenyimpan *+${formatCoins(reqAmount)}* ke bank.\n• Saldo Bank: *${formatCoins(updated.bank)}* / ${formatCoins(cap)}\n• Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  if (cmd === '.withdraw' || cmd === '.wd') {
    const bankBal = profile.bank || 0;
    const raw = String(args || '').trim().toLowerCase();

    if (!raw) {
      await reply(sock, remoteJid, msg, `🏦 *TARIK DARI BANK (.withdraw)*\nFormat: *.withdraw <jumlah|all>*\nSaldo Bank: *${formatCoins(bankBal)}*`);
      return true;
    }

    const amount = raw === 'all' ? bankBal : Number(raw);
    if (!Number.isInteger(amount) || amount <= 0) {
      await reply(sock, remoteJid, msg, '⚠️ Masukkan jumlah koin yang valid atau ketik *.withdraw all*.');
      return true;
    }
    if (amount > bankBal) {
      await reply(sock, remoteJid, msg, `🏦 Saldo bankmu tidak cukup (*${formatCoins(bankBal)}*).`);
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.bank = Math.max(0, (p.bank || 0) - amount);
      p.coins += amount;
    });
    await reply(
      sock,
      remoteJid,
      msg,
      `🏦 *PENARIKAN BERHASIL!*\nMenarik *+${formatCoins(amount)}* ke dompet.\n• Saldo Bank: *${formatCoins(updated.bank)}*\n• Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  if (cmd === '.shop') {
    const lines = SHOP_ITEMS.map((i) => `${i.emoji} *${i.name}* (\`${i.id}\`) — *${formatCoins(i.price)}*\n   _${i.desc}_`);
    await reply(
      sock,
      remoteJid,
      msg,
      `🛒 *TOKO ITEM OWO*\n💰 Saldo Dompet: *${formatCoins(profile.coins)}*\n\n${lines.join('\n')}\n\n_Beli dengan: *.buy <kode>* (contoh: *.buy charm*)_`
    );
    return true;
  }

  if (cmd === '.buy' || cmd === '.beli') {
    const item = SHOP_MAP[String(args || '').trim().toLowerCase()];
    if (!item) {
      await reply(sock, remoteJid, msg, '🛒 *ITEM TIDAK DITEMUKAN*\nKode tersedia: `charm`, `shield`, `drink`, `xpboost`, `elixir`.\n_Ketik *.shop* untuk melihat harga & kegunaannya._');
      return true;
    }
    if (profile.coins < item.price) {
      await reply(sock, remoteJid, msg, `💸 *KOIN KURANG*\nHarga *${item.name}* adalah *${formatCoins(item.price)}*, saldomu *${formatCoins(profile.coins)}*.`);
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
    await reply(sock, remoteJid, msg, `✅ *PEMBELIAN BERHASIL!*\nMembeli ${item.emoji} *${item.name}* seharga *${formatCoins(item.price)}*.\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (cmd === '.give') {
    const targets = extractTargetUsers(msg, '');
    const amountStr = String(args || '').split(/\s+/).find((t) => /^\d+$/.test(t));
    const amount = Number(amountStr || 0);
    if (targets.length === 0 || !Number.isInteger(amount) || amount <= 0) {
      await reply(sock, remoteJid, msg, '🤝 *TRANSFER KOIN (.give)*\nFormat: *.give @user <jumlah>*\nContoh: *.give @budi 200*\n_Pajak transfer 3% (gratis untuk 💎 VIP)._');
      return true;
    }
    const vip = isVip(profile);
    if (amount > profile.coins) {
      await reply(
        sock,
        remoteJid,
        msg,
        `💸 *SALDO TIDAK CUKUP*\nSaldomu saat ini *${formatCoins(profile.coins)}*, kurang untuk mengirim *${formatCoins(amount)}*.`
      );
      return true;
    }
    const tax = vip ? 0 : Math.floor(amount * 0.03);
    const received = amount - tax;
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await reply(sock, remoteJid, msg, '🙃 Tidak bisa mengirim koin ke akunmu sendiri!');
      return true;
    }
    const updatedSender = await updateOwoProfile(userKey, (p) => { p.coins -= amount; });
    const updatedTarget = await updateOwoProfile(targetKey, (p) => { p.coins += received; });
    if (tax > 0) await addBotTreasury(tax);
    const taxNote = vip ? '💎 *Bebas Pajak VIP*' : `🏛️ Pajak 3% (dipotong): *-${formatCoins(tax)}*`;
    await reply(
      sock,
      remoteJid,
      msg,
      `🤝 *TRANSFER BERHASIL!*\nMengirim *${formatCoins(amount)}* ke @${targetKey}!\n• ${taxNote}\n• Diterima @${targetKey}: *+${formatCoins(received)}*\n• Saldomu: *${formatCoins(updatedSender.coins)}*\n• Saldo @${targetKey}: *${formatCoins(updatedTarget.coins)}*`,
      { mentions: [targetJid] }
    );
    return true;
  }

  if (cmd === '.pinjam' || cmd === '.loan') {
    const maxLimit = getLoanLimit(profile.level);
    const [planRaw = '', amountRaw = ''] = String(args || '').trim().split(/\s+/);

    if (!planRaw) {
      const planLines = LOAN_PLANS.map((pl) => {
        const planMax = Math.floor(maxLimit * pl.limitRatio);
        return `*[${pl.id}] ${pl.name}* — Maks *${formatCoins(planMax)}* | Tempo *${pl.hours} jam* | Bunga *${Math.round(pl.interestRate * 100)}%*`;
      });
      const activeNote = profile.loan
        ? `\n\n⚠️ *Pinjaman Aktif:* *${formatCoins(profile.loan.totalDue)}* (Jatuh tempo: *${formatCooldown(Math.max(1000, profile.loan.dueAt - Date.now()))}*)\n_Bayar dengan *.bayar* sebelum jatuh tempo agar tidak dipenjara 1 hari!_`
        : '\n\n_Ambil pinjaman: *.pinjam <paket> [nominal]* (contoh: *.pinjam 1* atau *.pinjam 2 400*)_';
      await reply(
        sock,
        remoteJid,
        msg,
        [
          `🏦 *MENU PINJAMAN BANK OWO (Lv.${profile.level})*`,
          `💳 Limit Maksimal Levelmu: *${formatCoins(maxLimit)}*`,
          '',
          ...planLines,
          '',
          '⚖️ _Jika telat bayar melewati jatuh tempo, kamu akan dipenjara 24 jam!_',
        ].join('\n') + activeNote
      );
      return true;
    }

    if (profile.loan) {
      await reply(
        sock,
        remoteJid,
        msg,
        `⚠️ Kamu masih punya pinjaman aktif sebesar *${formatCoins(profile.loan.totalDue)}*!\n_Lunasi dulu dengan *.bayar* sebelum meminjam lagi._`
      );
      return true;
    }

    const plan = LOAN_PLANS.find((pl) => pl.id === planRaw || pl.name.toLowerCase() === planRaw.toLowerCase());
    if (!plan) {
      await reply(sock, remoteJid, msg, '⚠️ Paket pinjaman tidak ditemukan. Ketik *.pinjam* untuk melihat paket `1`, `2`, atau `3`.');
      return true;
    }

    const planMax = Math.floor(maxLimit * plan.limitRatio);
    const principal = amountRaw ? Number(amountRaw) : planMax;
    if (!Number.isInteger(principal) || principal <= 0 || principal > planMax) {
      await reply(
        sock,
        remoteJid,
        msg,
        `⚠️ Nominal pinjaman harus antara *1* hingga *${formatCoins(planMax)}* untuk paket *${plan.name}*.`
      );
      return true;
    }

    const interest = Math.ceil(principal * plan.interestRate);
    const totalDue = principal + interest;
    const now = Date.now();
    const dueAt = now + plan.hours * 60 * 60_000;

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins += principal;
      p.loan = {
        planId: plan.id,
        planName: plan.name,
        principal,
        interestRate: plan.interestRate,
        totalDue,
        takenAt: now,
        dueAt,
      };
    });

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `💳 *PINJAMAN DISETUJUI! (Paket ${plan.name})*`,
        `• Dana Diterima: *+${formatCoins(principal)}*`,
        `• Bunga (${Math.round(plan.interestRate * 100)}%): *${formatCoins(interest)}*`,
        `• Total Tagihan: *${formatCoins(totalDue)}*`,
        `• Jatuh Tempo: *${plan.hours} jam*`,
        `• Saldo Dompet: *${formatCoins(updated.coins)}*`,
        '',
        '⚠️ _Lunasi dengan *.bayar* sebelum jatuh tempo agar tidak dipenjara 1 hari!_',
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.bayar' || cmd === '.payloan') {
    if (!profile.loan) {
      await reply(sock, remoteJid, msg, '✅ Kamu tidak memiliki tagihan pinjaman bank saat ini.');
      return true;
    }
    const due = profile.loan.totalDue;
    if (profile.coins < due) {
      await reply(
        sock,
        remoteJid,
        msg,
        `💸 *SALDO DOMPET KURANG*\nTotal tagihanmu *${formatCoins(due)}*, sedangkan saldo dompetmu *${formatCoins(profile.coins)}*.\n_Jika uangmu ada di bank, tarik dulu dengan *.withdraw*._`
      );
      return true;
    }

    const interestPaid = Math.max(0, due - (profile.loan.principal || 0));
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= due;
      p.loan = null;
    });
    if (interestPaid > 0) await addBotTreasury(interestPaid);
    await reply(
      sock,
      remoteJid,
      msg,
      `✅ *PINJAMAN LUNAS!*\nTagihan sebesar *${formatCoins(due)}* telah dibayar.\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  if (cmd === '.topkoin') {
    const top = await getTopOwoProfiles(10);
    if (top.length === 0) {
      await reply(sock, remoteJid, msg, '🏆 *TOP KOIN OWO*\nBelum ada pemain yang terdaftar. Ketik *.hunt* atau *.daily* untuk mulai bermain!');
      return true;
    }
    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map((p, i) => {
      const total = p.coins + (p.bank || 0);
      const rank = medals[i] || `${i + 1}.`;
      return `${rank} *${p.name}* — *${formatCoins(total)}* (Lv.${p.level})`;
    });
    await reply(sock, remoteJid, msg, `🏆 *TOP KOIN OWO (Dompet + Bank)*\n\n${lines.join('\n')}`);
    return true;
  }

  if (cmd === '.shopsultan' || cmd === '.belisultan') {
    const totalBalance = (profile.coins || 0) + (profile.bank || 0);
    if (totalBalance < SULTAN_MIN_BALANCE) {
      await reply(
        sock,
        remoteJid,
        msg,
        `💎 *TOKO KHUSUS SULTAN*\nAkses terkunci! Kamu butuh total saldo (Dompet + Bank) minimal *${formatCoins(SULTAN_MIN_BALANCE)}* untuk membuka Toko Sultan.\nSaldo totalmu saat ini: *${formatCoins(totalBalance)}*.`
      );
      return true;
    }

    const rawArg = String(args || '').trim().toLowerCase();
    const itemCode = cmd === '.belisultan'
      ? rawArg.split(/\s+/)[0] || ''
      : rawArg.startsWith('beli ')
        ? rawArg.slice(5).trim().split(/\s+/)[0] || ''
        : '';

    if (!itemCode) {
      const list = SULTAN_ITEMS.map((i) => (
        `${i.emoji} *${i.name}* (\`${i.id}\`) — *${formatCoins(i.price)}*\n  _${i.desc}_`
      )).join('\n\n');
      await reply(
        sock,
        remoteJid,
        msg,
        `💎 *TOKO & ITEM SULTAN*\nDompet: *${formatCoins(profile.coins)}* | Sultan Shard: *🎫 ${profile.sultanShards || 0}/5*\n\n${list}\n\n_Beli item dengan *.belisultan <kode>* (contoh: *.belisultan vip7*)._`
      );
      return true;
    }

    const item = SULTAN_MAP[itemCode];
    if (!item) {
      await reply(sock, remoteJid, msg, `🔍 Item Sultan \`${itemCode}\` tidak ditemukan. Ketik *.shopsultan* untuk melihat daftarnya.`);
      return true;
    }
    if (item.id === 'brankas' && (profile.vaultLevel || 0) >= SULTAN_VAULT_MAX_LEVEL) {
      await reply(sock, remoteJid, msg, `🔐 *BRANKAS SULTAN MAKSIMAL!*\nBrankas milikmu sudah mencapai level tertinggi (*Lv.${SULTAN_VAULT_MAX_LEVEL}*).`);
      return true;
    }
    if (profile.coins < item.price) {
      await reply(sock, remoteJid, msg, `💸 *DOMPET TIDAK CUKUP*\nHarga *${item.name}* adalah *${formatCoins(item.price)}*, saldo dompetmu *${formatCoins(profile.coins)}*.\n_Tarik dari bank dengan *.withdraw* jika koinmu di bank._`);
      return true;
    }

    const now = Date.now();
    if (item.id === 'goldencrate' || item.id === 'jackpotcrate') {
      const isJackpot = item.id === 'jackpotcrate';
      const rollCount = isJackpot ? 2 : 1;
      const shardsGain = isJackpot ? 2 + Math.floor(Math.random() * 3) : 1;
      const poolRarities = isJackpot
        ? ['Mythic', 'Mythic', 'Mythic', 'Legendary', 'Legendary', 'Secret']
        : ['Epic', 'Epic', 'Epic', 'Mythic', 'Mythic', 'Legendary', 'Secret'];
      const rewards = [];
      for (let i = 0; i < rollCount; i++) {
        const rarity = poolRarities[Math.floor(Math.random() * poolRarities.length)];
        const animal = rollAnimalByRarity(rarity);
        if (animal) rewards.push(animal);
      }

      const updated = await updateOwoProfile(userKey, (p) => {
        p.coins -= item.price;
        p.sultanShards = (p.sultanShards || 0) + shardsGain;
        for (const a of rewards) {
          p.zoo[a.id] = (p.zoo[a.id] || 0) + 1;
          markDiscovered(p, a.id);
        }
      });
      const petLines = rewards.map((a) => `• ${a.emoji} *${a.name}* (${a.rarity})`).join('\n');
      const shardNote = updated.sultanShards >= 5
        ? '\n🏅 _Gelar *Sultan Sejati* sudah terbuka! Klaim lewat *.claimtitle*._'
        : '';
      await reply(
        sock,
        remoteJid,
        msg,
        `${item.emoji} *${item.name.toUpperCase()} DIBUKA!*\n\n${petLines}\n• *+${shardsGain} Sultan Shard* (Total: *${updated.sultanShards}/5*)${shardNote}\n\n💰 Sisa Dompet: *${formatCoins(updated.coins)}*`
      );
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= item.price;
      if (item.id === 'vip7') p.vipUntil = Math.max(now, p.vipUntil || 0) + 7 * 86_400_000;
      else if (item.id === 'vip30') p.vipUntil = Math.max(now, p.vipUntil || 0) + 30 * 86_400_000;
      else if (item.id === 'asuransi') p.insuranceUntil = Math.max(now, p.insuranceUntil || 0) + 7 * 86_400_000;
      else if (item.id === 'brankas') p.vaultLevel = (p.vaultLevel || 0) + 1;
    });

    const extraInfo = item.id === 'brankas'
      ? `\n🏦 Kapasitas Bank sekarang: *${formatCoins(getBankCapacity(updated))}* (Brankas Lv.${updated.vaultLevel})`
      : '';
    await reply(
      sock,
      remoteJid,
      msg,
      `✅ *PEMBELIAN SULTAN BERHASIL!*\nKamu membeli ${item.emoji} *${item.name}* seharga *${formatCoins(item.price)}*.${extraInfo}\n💰 Sisa Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  return false;
}
