import {
  ANIMAL_MAP,
  ASSET_MAX_LEVEL,
  SULTAN_ASSETS,
  SULTAN_ASSET_MAP,
  WEALTH_TAX_THRESHOLD,
  addBotTreasury,
  collectDailyWealthTax,
  getAssetDailyIncome,
  getAssetUpgradeCost,
  getTopDermawanProfiles,
  getTotalAssetValue,
  getTotalWealth,
  isVip,
  updateOwoProfile,
} from '../../utils/owoStore.js';
import { renderFlexCard } from './owoCard.js';
import { formatCoins, formatCooldown, pruneExpiredMap, reply, todayStr } from './owoShared.js';

const GIVEAWAY_TTL_MS = 5 * 60_000;
const activeGiveaways = new Map();

export async function handleOwoSultan({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  const now = Date.now();
  pruneExpiredMap(activeGiveaways, (g) => g.expiresAt <= now, 50);

  if (cmd === '.hujan' || cmd === '.giveaway') {
    if (!remoteJid.endsWith('@g.us')) {
      await reply(sock, remoteJid, msg, '🌧️ Fitur *.hujan* / *.giveaway* hanya bisa digunakan di dalam grup!');
      return true;
    }

    const parts = String(args || '').trim().split(/\s+/).filter(Boolean);
    const totalReq = Number(parts[0] || 0);
    const slots = parts[1] ? Number(parts[1]) : 5;

    if (!Number.isInteger(totalReq) || totalReq < 1000 || !Number.isInteger(slots) || slots < 2 || slots > 20) {
      await reply(
        sock,
        remoteJid,
        msg,
        `🌧️ *HUJAN KOIN / GIVEAWAY SULTAN*\nFormat: *${cmd} <jumlah> [slot 2-20]*\nMinimal total *1.000 🪙* dan minimal *100 🪙/slot*.\nContoh: *${cmd} 50000 5*`
      );
      return true;
    }

    const share = Math.floor(totalReq / slots);
    if (share < 100) {
      await reply(sock, remoteJid, msg, '⚠️ Bagian per orang minimal *100 🪙*. Naikkan jumlah koin atau kurangi slot.');
      return true;
    }

    const actualTotal = share * slots;
    if (actualTotal > profile.coins) {
      await reply(sock, remoteJid, msg, `💸 Saldo dompetmu tidak cukup! Butuh *${formatCoins(actualTotal)}*, dompetmu *${formatCoins(profile.coins)}*.`);
      return true;
    }

    const existing = activeGiveaways.get(remoteJid);
    if (existing && existing.expiresAt > now && existing.claimed.size < existing.slots) {
      await reply(sock, remoteJid, msg, `⏳ Masih ada giveaway aktif dari *${existing.hostName}*! Ketik *.klaim* untuk mengambil sisanya.`);
      return true;
    }

    const prevDonated = profile.donated || 0;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= actualTotal;
      p.donated = (p.donated || 0) + actualTotal;
    });

    activeGiveaways.set(remoteJid, {
      hostKey: userKey,
      hostName: profile.name || userKey,
      total: actualTotal,
      share,
      slots,
      claimed: new Set(),
      expiresAt: now + GIVEAWAY_TTL_MS,
    });

    const unlockedDermawan = prevDonated < 100_000 && updated.donated >= 100_000
      ? '\n🏅 _Gelar *Dermawan Grup* terbuka! Ketik *.claimtitle* untuk memasangnya._'
      : '';

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🌧️ *HUJAN KOIN SULTAN!${isVip(profile, now) ? ' 💎 VIP' : ''}*`,
        `*${profile.name}* membagikan *${formatCoins(actualTotal)}* untuk *${slots} orang tercepat*!`,
        `• Hadiah per orang: *${formatCoins(share)}*`,
        `• Poin Dermawan: *${formatCoins(updated.donated)}*`,
        '',
        '⚡ Ketik *.klaim* sekarang sebelum kehabisan! (Berlaku 5 menit)',
        unlockedDermawan,
      ].filter(Boolean).join('\n')
    );
    return true;
  }

  if (cmd === '.klaim' || cmd === '.ambil') {
    const g = activeGiveaways.get(remoteJid);
    if (!g || g.expiresAt <= now) {
      if (g) activeGiveaways.delete(remoteJid);
      await reply(sock, remoteJid, msg, '📭 Tidak ada *.hujan* / *.giveaway* yang aktif di grup ini saat ini.');
      return true;
    }
    if (g.hostKey === userKey) {
      await reply(sock, remoteJid, msg, '🎁 Kamu tidak bisa mengklaim giveaway yang kamu bagikan sendiri!');
      return true;
    }
    if (g.claimed.has(userKey)) {
      await reply(sock, remoteJid, msg, '⚠️ Kamu sudah mengklaim bagianmu dari giveaway ini!');
      return true;
    }

    g.claimed.add(userKey);
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins += g.share;
    });
    const remaining = g.slots - g.claimed.size;
    if (remaining <= 0) {
      activeGiveaways.delete(remoteJid);
    }

    const tail = remaining > 0
      ? `Sisa slot: *${remaining}/${g.slots}*`
      : '🎉 *Semua slot telah habis diklaim!*';
    await reply(
      sock,
      remoteJid,
      msg,
      `🪙 *BERHASIL KLAIM!*\nKamu mendapat *+${formatCoins(g.share)}* dari hujan koin *${g.hostName}*!\n• Dompet: *${formatCoins(updated.coins)}*\n• ${tail}`
    );
    return true;
  }

  if (cmd === '.topdermawan') {
    const top = await getTopDermawanProfiles(10);
    if (top.length === 0) {
      await reply(sock, remoteJid, msg, '🌧️ *LEADERBOARD DERMAWAN*\nBelum ada Sultan yang membagikan koin lewat *.hujan* / *.giveaway*.');
      return true;
    }
    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map((p, i) => {
      const rank = medals[i] || `${i + 1}.`;
      const vip = isVip(p, now) ? ' 💎' : '';
      return `${rank} *${p.name}*${vip} — *${formatCoins(p.donated)}*`;
    });
    await reply(sock, remoteJid, msg, `🌧️ *TOP DERMAWAN OWO*\n\n${lines.join('\n')}`);
    return true;
  }

  if (cmd === '.flex') {
    const totalWealth = (profile.coins || 0) + (profile.bank || 0);
    const rareSet = new Set(['Mythic', 'Legendary', 'Secret']);
    const rares = Object.entries(profile.zoo || {})
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ ...ANIMAL_MAP[id], qty }))
      .filter((a) => a && rareSet.has(a.rarity));
    const rankOrder = { Secret: 3, Legendary: 2, Mythic: 1 };
    rares.sort((a, b) => (rankOrder[b.rarity] - rankOrder[a.rarity]) || (b.power - a.power));

    const rareLines = rares.length > 0
      ? rares.slice(0, 8).map((a) => `• ${a.emoji} *${a.name}* (${a.rarity}) ×${a.qty}`).join('\n')
      : '• _Belum memiliki hewan Mythic/Legendary/Secret_';

    const caption = [
      `👑 *SULTAN FLEX — ${profile.name}*${isVip(profile, now) ? ' 💎 VIP' : ''}`,
      ...(profile.title ? [`• *Gelar:* 🏅 ${profile.title}`] : []),
      `• *Total Kekayaan:* *${formatCoins(totalWealth)}*`,
      `• *Dompet:* ${formatCoins(profile.coins)} | *Bank:* ${formatCoins(profile.bank || 0)}`,
      `• *Poin Dermawan:* ${formatCoins(profile.donated || 0)}`,
      '',
      '*Koleksi Hewan Langka:*',
      rareLines,
    ].join('\n');

    try {
      const cardImg = await renderFlexCard(profile);
      await sock.sendMessage(remoteJid, { image: cardImg, caption }, { quoted: msg });
    } catch {
      await reply(sock, remoteJid, msg, caption);
    }
    return true;
  }

  if (cmd === '.aset' || cmd === '.bisnis') {
    const assets = profile.assets || {};
    const dailyTotal = getAssetDailyIncome(profile);
    const lines = SULTAN_ASSETS.map((a) => {
      const lv = assets[a.id] || 0;
      const nextCost = getAssetUpgradeCost(a, lv);
      const costText = lv >= ASSET_MAX_LEVEL ? 'MAX LEVEL' : `Upgrade: *${formatCoins(nextCost)}*`;
      const curIncome = lv * a.dailyIncomePerLevel;
      return `${a.emoji} *${a.name}* (\`${a.id}\`) — *Lv.${lv}/${ASSET_MAX_LEVEL}*\n   Income: *${formatCoins(curIncome)}/hari* (+${formatCoins(a.dailyIncomePerLevel)}/lv)\n   ${costText}`;
    });

    const elapsedHours = profile.lastAssetClaim ? Math.min(48, Math.floor((now - profile.lastAssetClaim) / 3_600_000)) : 0;
    const pending = dailyTotal > 0 ? Math.floor((dailyTotal / 24) * elapsedHours) : 0;
    const assetVal = getTotalAssetValue(profile);
    const totalWealth = getTotalWealth(profile);
    const taxActive = totalWealth > WEALTH_TAX_THRESHOLD;

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🏢 *ASET BISNIS SULTAN — ${profile.name}*`,
        `• Nilai Aset: *${formatCoins(assetVal)}* | Total Kekayaan: *${formatCoins(totalWealth)}*`,
        `• Total Passive Income: *${formatCoins(dailyTotal)}/hari*`,
        `• Siap Diklaim (${elapsedHours}/48 jam): *${formatCoins(pending)}*`,
        `• Pajak (>50 jt): ${taxActive ? '🏛️ *Aktif* (10% panen + 1%/hari kelebihan)' : 'Belum kena (≤ 50 jt)'}`,
        '',
        ...lines,
        '',
        '_Beli/Upgrade: *.beliaset <kode>* | Klaim hasil: *.klaimaset*_',
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.beliaset' || cmd === '.upgradeaset') {
    const code = String(args || '').trim().toLowerCase().split(/\s+/)[0] || '';
    const asset = SULTAN_ASSET_MAP[code];
    if (!asset) {
      const assets = profile.assets || {};
      const detailLines = SULTAN_ASSETS.map((a) => {
        const lv = assets[a.id] || 0;
        const nextCost = getAssetUpgradeCost(a, lv);
        const actionLabel = lv === 0
          ? `Beli Lv.1: *${formatCoins(nextCost)}*`
          : lv >= ASSET_MAX_LEVEL
            ? 'Status: *MAX LEVEL*'
            : `Upgrade ke Lv.${lv + 1}: *${formatCoins(nextCost)}*`;
        const ladder = Array.from({ length: ASSET_MAX_LEVEL }, (_, i) => (
          `Lv.${i + 1}: ${formatCoins(getAssetUpgradeCost(a, i))}`
        )).join(' | ');
        return [
          `${a.emoji} *${a.name}* (\`${a.id}\`) — Milikmu: *Lv.${lv}/${ASSET_MAX_LEVEL}*`,
          `• ${actionLabel}`,
          `• Income: *+${formatCoins(a.dailyIncomePerLevel)}/hari* per level (Maks Lv.${ASSET_MAX_LEVEL}: *${formatCoins(a.dailyIncomePerLevel * ASSET_MAX_LEVEL)}/hari*)`,
          `• Rincian Biaya: ${ladder}`,
        ].join('\n');
      });

      await reply(
        sock,
        remoteJid,
        msg,
        [
          `🏢 *BELI / UPGRADE ASET SULTAN*`,
          `Dompetmu: *${formatCoins(profile.coins)}*`,
          '',
          ...detailLines,
          '',
          '_Cara pakai: *.beliaset <kode>* (contoh: *.beliaset zoovip*)_',
          '_Catatan: Total kekayaan > 50.000.000 🪙 kena pajak 10% panen + 1%/hari kelebihan._',
        ].join('\n')
      );
      return true;
    }

    const curLv = profile.assets?.[asset.id] || 0;
    if (curLv >= ASSET_MAX_LEVEL) {
      await reply(sock, remoteJid, msg, `${asset.emoji} *${asset.name}* sudah mencapai level maksimal (*Lv.${ASSET_MAX_LEVEL}*)!`);
      return true;
    }

    const cost = getAssetUpgradeCost(asset, curLv);
    if (profile.coins < cost) {
      await reply(
        sock,
        remoteJid,
        msg,
        [
          '💸 *SALDO DOMPET KURANG*',
          `• Aset: ${asset.emoji} *${asset.name}* (Lv.${curLv} → Lv.${curLv + 1})`,
          `• Biaya: *${formatCoins(cost)}*`,
          `• Dompetmu: *${formatCoins(profile.coins)}* (Kurang *${formatCoins(cost - profile.coins)}*)`,
        ].join('\n')
      );
      return true;
    }

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= cost;
      p.assets = p.assets || {};
      p.assets[asset.id] = curLv + 1;
      if (!p.lastAssetClaim) p.lastAssetClaim = now;
    });

    const newLv = curLv + 1;
    const newDaily = getAssetDailyIncome(updated);
    const nextUpgradeCost = getAssetUpgradeCost(asset, newLv);
    const nextLine = newLv >= ASSET_MAX_LEVEL
      ? '• Upgrade Berikutnya: *MAX LEVEL*'
      : `• Upgrade Berikutnya (Lv.${newLv + 1}): *${formatCoins(nextUpgradeCost)}*`;

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🎉 *ASET BERHASIL ${curLv === 0 ? 'DIBELI' : 'DI-UPGRADE'}!*`,
        `• ${asset.emoji} *${asset.name}*: *Lv.${curLv} → Lv.${newLv}/${ASSET_MAX_LEVEL}*`,
        `• Biaya: *-${formatCoins(cost)}*`,
        `• Income Aset Ini: *${formatCoins(newLv * asset.dailyIncomePerLevel)}/hari*`,
        `• Total Passive Income: *${formatCoins(newDaily)}/hari*`,
        nextLine,
        `• Sisa Dompet: *${formatCoins(updated.coins)}*`,
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.klaimaset' || cmd === '.panen') {
    const dailyTotal = getAssetDailyIncome(profile);
    if (dailyTotal <= 0) {
      await reply(sock, remoteJid, msg, '🏢 Kamu belum memiliki aset bisnis. Ketik *.aset* untuk membeli aset pertamamu!');
      return true;
    }

    const lastClaim = profile.lastAssetClaim || now;
    const elapsedMs = Math.max(0, now - lastClaim);
    const elapsedHours = Math.min(48, Math.floor(elapsedMs / 3_600_000));
    if (elapsedHours < 1) {
      const waitMs = 3_600_000 - elapsedMs;
      await reply(sock, remoteJid, msg, `⏳ *BELUM BISA PANEN*\nMinimal akumulasi 1 jam. Coba lagi dalam *${formatCooldown(waitMs)}*.`);
      return true;
    }

    const gross = Math.floor((dailyTotal / 24) * elapsedHours);
    const isTaxable = getTotalWealth(profile) > WEALTH_TAX_THRESHOLD;
    const incomeTax = isTaxable ? Math.floor(gross * 0.1) : 0;
    const netEarned = gross - incomeTax;
    let wealthTaxPaid = 0;

    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins += netEarned;
      p.lastAssetClaim = now;
      wealthTaxPaid = collectDailyWealthTax(p, todayStr());
    });
    if (incomeTax + wealthTaxPaid > 0) await addBotTreasury(incomeTax + wealthTaxPaid);

    const taxLines = [
      ...(incomeTax > 0 ? [`• Pajak Hasil Aset (10%): *-${formatCoins(incomeTax)}*`] : []),
      ...(wealthTaxPaid > 0 ? [`• Pajak Kekayaan Harian (1% > 50jt): *-${formatCoins(wealthTaxPaid)}*`] : []),
    ];

    await reply(
      sock,
      remoteJid,
      msg,
      [
        '💰 *PASSIVE INCOME DIKLAIM!*',
        `• Durasi akumulasi: *${elapsedHours} jam* (maks. 48 jam)`,
        `• Hasil Kotor: *+${formatCoins(gross)}*`,
        ...taxLines,
        `• Bersih Diterima: *+${formatCoins(netEarned)}*`,
        `• Saldo Dompet: *${formatCoins(updated.coins)}*`,
      ].join('\n')
    );
    return true;
  }

  return false;
}
