import { randomInt } from 'node:crypto';
import { SHOP_ITEMS, advanceQuest, markDiscovered, rollAnimalByRarity, updateOwoProfile } from '../../utils/owoStore.js';
import { formatCoins, formatCooldown, parseBet, pruneExpiredMap, reply, todayStr } from './owoShared.js';

const CRATE_COST = 120;
const CRATE_RARITIES = ['Rare', 'Rare', 'Rare', 'Epic', 'Epic', 'Mythic', 'Legendary'];

const PRAY_COOLDOWN_MS = 30 * 60_000;
const BET_COOLDOWN_MS = 3_000;
const BJ_EXPIRE_MS = 120_000;
const SLOT_SYMBOLS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];

// Atur peluang slot (dalam persen, total <= 100):
// - tripleWinChance: peluang 3 simbol sama (5x, atau 10x jika 7️⃣)
// - pairWinChance: peluang 2 simbol sama (2x)
// - groupWinCdMs: jeda anti-menang beruntun di grup yang sama (ms)
const SLOT_CONFIG = {
  tripleWinChance: 10,
  pairWinChance: 25,
  jackpotSevenShare: 0.2,
  groupWinCdMs: 10_000,
};

const groupWinCooldowns = new Map();
const RPS_CHOICES = {
  batu: { label: '🪨 Batu', beats: 'gunting' },
  gunting: { label: '✂️ Gunting', beats: 'kertas' },
  kertas: { label: '📄 Kertas', beats: 'batu' },
};

const activeBlackjack = new Map();
const betCooldowns = new Map();

function pickDifferentSymbol(excludeList) {
  const pool = SLOT_SYMBOLS.filter((s) => !excludeList.includes(s));
  return pool[randomInt(0, pool.length)];
}

function rollSlotOutcome({ forceWin = false, blockWin = false } = {}) {
  if (forceWin) {
    const sym = SLOT_SYMBOLS[randomInt(0, SLOT_SYMBOLS.length)];
    return { r1: sym, r2: sym, r3: sym };
  }

  const roll = randomInt(0, 100);
  const tripleCut = SLOT_CONFIG.tripleWinChance;
  const pairCut = tripleCut + SLOT_CONFIG.pairWinChance;

  if (!blockWin && roll < tripleCut) {
    const isSeven = Math.random() < SLOT_CONFIG.jackpotSevenShare;
    const sym = isSeven
      ? '7️⃣'
      : SLOT_SYMBOLS.filter((s) => s !== '7️⃣')[randomInt(0, SLOT_SYMBOLS.length - 1)];
    return { r1: sym, r2: sym, r3: sym };
  }

  if (!blockWin && roll < pairCut) {
    const pairSym = SLOT_SYMBOLS[randomInt(0, SLOT_SYMBOLS.length)];
    const diffSym = pickDifferentSymbol([pairSym]);
    const reels = [pairSym, pairSym, diffSym];
    // Acak posisi simbol berbeda agar tidak selalu di kanan
    const swapIdx = randomInt(0, 3);
    [reels[2], reels[swapIdx]] = [reels[swapIdx], reels[2]];
    return { r1: reels[0], r2: reels[1], r3: reels[2] };
  }

  // Kalah: pastikan tidak ada 2 atau 3 simbol yang sama
  const r1 = SLOT_SYMBOLS[randomInt(0, SLOT_SYMBOLS.length)];
  const r2 = pickDifferentSymbol([r1]);
  const r3 = pickDifferentSymbol([r1, r2]);
  return { r1, r2, r3 };
}

function checkBetCooldown(userKey) {
  const now = Date.now();
  pruneExpiredMap(betCooldowns, (ts) => now - ts >= BET_COOLDOWN_MS);
  const wait = BET_COOLDOWN_MS - (now - (betCooldowns.get(userKey) || 0));
  if (wait > 0) return wait;
  betCooldowns.set(userKey, now);
  return 0;
}

const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const CARD_SUITS = ['♠️', '♥️', '♦️', '♣️'];

function drawCard() {
  const rank = CARD_RANKS[Math.floor(Math.random() * CARD_RANKS.length)];
  const suit = CARD_SUITS[Math.floor(Math.random() * CARD_SUITS.length)];
  return { rank, suit };
}

function handValue(hand) {
  let total = 0;
  let aces = 0;
  for (const c of hand) {
    if (c.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (c.rank === 'K' || c.rank === 'Q' || c.rank === 'J') {
      total += 10;
    } else {
      total += Number(c.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

function formatHand(hand) {
  return hand.map((c) => `${c.rank}${c.suit}`).join(' ');
}

async function settleBlackjack({ sock, remoteJid, msg, userKey, game, stand = false }) {
  const playerVal = handValue(game.player);
  if (!stand && playerVal <= 21 && !(game.player.length === 2 && playerVal === 21)) {
    await reply(
      sock,
      remoteJid,
      msg,
      [
        `🃏 *BLACKJACK OWO* (Taruhan: *${formatCoins(game.bet)}*)`,
        `• Kartumu: ${formatHand(game.player)} (*${playerVal}*)`,
        `• Kartu Bandar: ${game.dealer[0].rank}${game.dealer[0].suit} 🂠`,
        '',
        '_Ketik *.hit* untuk tambah kartu atau *.stand* untuk berhenti._',
      ].join('\n')
    );
    return;
  }

  activeBlackjack.delete(`${remoteJid}:${userKey}`);
  while (playerVal <= 21 && handValue(game.dealer) < 17) {
    game.dealer.push(drawCard());
  }
  const dealerVal = handValue(game.dealer);
  const naturalBj = game.player.length === 2 && playerVal === 21 && dealerVal !== 21;

  let net = 0;
  let resultLine = '';
  if (playerVal > 21) {
    net = -game.bet;
    resultLine = `💥 *BUST!* Kamu kalah (*-${formatCoins(game.bet)}*)`;
  } else if (naturalBj) {
    net = Math.floor(game.bet * 1.5);
    resultLine = `🎉 *BLACKJACK!* (*+${formatCoins(net)}*)`;
  } else if (dealerVal > 21 || playerVal > dealerVal) {
    net = game.bet;
    resultLine = `🎉 *MENANG!* (*+${formatCoins(game.bet)}*)`;
  } else if (playerVal === dealerVal) {
    resultLine = '🤝 *SERI (PUSH)!* Taruhan dikembalikan.';
  } else {
    net = -game.bet;
    resultLine = `😢 *KALAH!* (*-${formatCoins(game.bet)}*)`;
  }

  const updated = await updateOwoProfile(userKey, (p) => {
    p.coins = Math.max(0, p.coins + net);
    advanceQuest(p, 'play', todayStr());
  });

  await reply(
    sock,
    remoteJid,
    msg,
    [
      '🃏 *HASIL BLACKJACK OWO*',
      `• Kartumu: ${formatHand(game.player)} (*${playerVal}*)`,
      `• Kartu Bandar: ${formatHand(game.dealer)} (*${dealerVal}*)`,
      '',
      resultLine,
      `💰 Saldo Dompet: *${formatCoins(updated.coins)}*`,
    ].join('\n')
  );
}

export async function handleOwoCasino({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  if (cmd === '.slot' || cmd === '.cf' || cmd === '.coinflip' || cmd === '.dice' || cmd === '.dadu' || cmd === '.rps' || cmd === '.suit' || cmd === '.bj' || cmd === '.blackjack') {
    const waitMs = checkBetCooldown(userKey);
    if (waitMs > 0) {
      await reply(sock, remoteJid, msg, `⏳ Pelan-pelan, tunggu *${formatCooldown(waitMs)}* sebelum bertaruh lagi.`);
      return true;
    }
  }

  if (cmd === '.slot') {
    const bet = parseBet(args || '50', profile.coins);
    if (!bet || bet > profile.coins) {
      await reply(sock, remoteJid, msg, `🎰 *MESIN SLOT OWO*\nTaruhan tidak valid atau koin kurang. Saldo: *${formatCoins(profile.coins)}*\nContoh: *.slot 100* atau *.slot all*`);
      return true;
    }

    const now = Date.now();
    pruneExpiredMap(groupWinCooldowns, (ts) => now - ts >= SLOT_CONFIG.groupWinCdMs, 100);
    const recentGroupWin = (groupWinCooldowns.get(remoteJid) || 0) > now - SLOT_CONFIG.groupWinCdMs;

    const { r1, r2, r3 } = rollSlotOutcome({
      forceWin: Boolean(profile.autoWin),
      blockWin: recentGroupWin && !profile.autoWin,
    });

    let multiplier = 0;
    if (r1 === r2 && r2 === r3) {
      multiplier = r1 === '7️⃣' ? 10 : 5;
    } else if (r1 === r2 || r2 === r3 || r1 === r3) {
      multiplier = 2;
    }
    if (multiplier > 0 && !profile.autoWin) {
      groupWinCooldowns.set(remoteJid, now);
    }

    const net = multiplier > 0 ? bet * (multiplier - 1) : -bet;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const status = multiplier > 0
      ? `🎉 *MENANG ${multiplier}×!* (*+${formatCoins(net)}*)`
      : `😢 *KALAH!* (*-${formatCoins(bet)}*)`;

    await reply(sock, remoteJid, msg, `🎰 | ${r1} | ${r2} | ${r3} |\n\n${status}\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (cmd === '.cf' || cmd === '.coinflip') {
    const [sideRaw = '', betRaw = '50'] = (args || '').trim().split(/\s+/);
    const side = sideRaw.toLowerCase();
    const pick = side === 'h' || side === 'head' || side === 'kepala'
      ? 'head'
      : side === 't' || side === 'tail' || side === 'ekor'
        ? 'tail'
        : '';

    const bet = parseBet(betRaw, profile.coins);
    if (!pick || !bet || bet > profile.coins) {
      await reply(sock, remoteJid, msg, `🪙 *LEMPAR KOIN (.cf)*\nFormat: *.cf <h|t> <taruhan>*\nSaldo: *${formatCoins(profile.coins)}*\nContoh: *.cf h 100*`);
      return true;
    }

    const result = profile.autoWin ? pick : (Math.random() < 0.5 ? 'head' : 'tail');
    const win = pick === result;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + (win ? bet : -bet));
      advanceQuest(p, 'play', todayStr());
    });

    await reply(
      sock,
      remoteJid,
      msg,
      `🪙 *COIN FLIP*\n• Pilihanmu: *${pick.toUpperCase()}* | Hasil: *${result.toUpperCase()}*\n• ${win ? `🎉 Menang *+${formatCoins(bet)}*` : `😢 Kalah *-${formatCoins(bet)}*`}\n• 💰 Saldo Dompet: *${formatCoins(updated.coins)}*`
    );
    return true;
  }

  if (cmd === '.dice' || cmd === '.dadu') {
    const bet = parseBet(args || '25', profile.coins);
    if (!bet || bet > profile.coins) {
      await reply(sock, remoteJid, msg, `🎲 *ADU DADU OWO*\nTaruhan tidak valid atau koin kurang. Saldo: *${formatCoins(profile.coins)}*\nContoh: *.dice 50* atau *.dice all*`);
      return true;
    }

    let p1 = 1 + Math.floor(Math.random() * 6);
    let p2 = 1 + Math.floor(Math.random() * 6);
    let b1 = 1 + Math.floor(Math.random() * 6);
    let b2 = 1 + Math.floor(Math.random() * 6);
    if (profile.autoWin) {
      p1 = 5 + Math.floor(Math.random() * 2);
      p2 = 5 + Math.floor(Math.random() * 2);
      b1 = 1 + Math.floor(Math.random() * 3);
      b2 = 1 + Math.floor(Math.random() * 3);
    }
    const playerSum = p1 + p2;
    const botSum = b1 + b2;

    const net = playerSum > botSum ? bet : playerSum < botSum ? -bet : 0;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const outcome = net > 0
      ? `🎉 *MENANG!* (*+${formatCoins(bet)}*)`
      : net < 0
        ? `😢 *KALAH!* (*-${formatCoins(bet)}*)`
        : '🤝 *SERI!* Taruhan dikembalikan.';

    await reply(
      sock,
      remoteJid,
      msg,
      [
        '🎲 *ADU DADU OWO*',
        `• Dadumu: [${p1}] + [${p2}] = *${playerSum}*`,
        `• Dadu Bot: [${b1}] + [${b2}] = *${botSum}*`,
        '',
        outcome,
        `💰 Saldo Dompet: *${formatCoins(updated.coins)}*`,
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.rps' || cmd === '.suit') {
    const [choiceRaw = '', betRaw = '25'] = (args || '').trim().split(/\s+/);
    const pick = choiceRaw.toLowerCase();
    const bet = parseBet(betRaw, profile.coins);
    if (!RPS_CHOICES[pick] || !bet || bet > profile.coins) {
      await reply(sock, remoteJid, msg, `✊✌️🖐️ *SUIT OWO (.rps)*\nFormat: *.rps <batu|gunting|kertas> [taruhan]*\nSaldo: *${formatCoins(profile.coins)}*\nContoh: *.rps batu 50*`);
      return true;
    }

    const keys = Object.keys(RPS_CHOICES);
    const botPick = profile.autoWin
      ? RPS_CHOICES[pick].beats
      : keys[Math.floor(Math.random() * keys.length)];
    const net = pick === botPick ? 0 : RPS_CHOICES[pick].beats === botPick ? bet : -bet;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const outcome = net > 0
      ? `🎉 *MENANG!* (*+${formatCoins(bet)}*)`
      : net < 0
        ? `😢 *KALAH!* (*-${formatCoins(bet)}*)`
        : '🤝 *SERI!* Taruhan dikembalikan.';

    await reply(
      sock,
      remoteJid,
      msg,
      [
        '✊✌️🖐️ *SUIT OWO*',
        `• Kamu: ${RPS_CHOICES[pick].label}`,
        `• Bot: ${RPS_CHOICES[botPick].label}`,
        '',
        outcome,
        `💰 Saldo Dompet: *${formatCoins(updated.coins)}*`,
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.bj' || cmd === '.blackjack') {
    const bjKey = `${remoteJid}:${userKey}`;
    const existing = activeBlackjack.get(bjKey);
    if (existing && Date.now() <= existing.expiresAt) {
      await reply(sock, remoteJid, msg, '🃏 Kamu masih punya sesi *.bj* yang aktif! Ketik *.hit* atau *.stand*.');
      return true;
    }
    if (existing) activeBlackjack.delete(bjKey);

    const bet = parseBet(args || '50', profile.coins);
    if (!bet || bet > profile.coins) {
      await reply(sock, remoteJid, msg, `🃏 *BLACKJACK OWO*\nTaruhan tidak valid atau koin kurang. Saldo: *${formatCoins(profile.coins)}*\nContoh: *.bj 50* atau *.bj all*`);
      return true;
    }

    const now = Date.now();
    pruneExpiredMap(activeBlackjack, (g) => now > g.expiresAt);
    const game = {
      bet,
      expiresAt: now + BJ_EXPIRE_MS,
      player: profile.autoWin
        ? [{ rank: 'A', suit: '♠️' }, { rank: 'K', suit: '♥️' }]
        : [drawCard(), drawCard()],
      dealer: profile.autoWin
        ? [{ rank: '9', suit: '♦️' }, { rank: '8', suit: '♣️' }]
        : [drawCard(), drawCard()],
    };
    activeBlackjack.set(bjKey, game);
    await settleBlackjack({ sock, remoteJid, msg, userKey, game, stand: false });
    return true;
  }

  if (cmd === '.hit' || cmd === '.stand') {
    const bjKey = `${remoteJid}:${userKey}`;
    const game = activeBlackjack.get(bjKey);
    if (!game || Date.now() > game.expiresAt) {
      activeBlackjack.delete(bjKey);
      await reply(sock, remoteJid, msg, '🃏 Belum ada sesi Blackjack aktif (atau sesi sebelumnya kedaluwarsa 2 menit).\n_Ketik *.bj <taruhan>* untuk memulai permainan baru._');
      return true;
    }
    if (cmd === '.hit') {
      game.player.push(drawCard());
      await settleBlackjack({ sock, remoteJid, msg, userKey, game, stand: false });
    } else {
      await settleBlackjack({ sock, remoteJid, msg, userKey, game, stand: true });
    }
    return true;
  }

  if (cmd === '.pray') {
    const now = Date.now();
    const wait = PRAY_COOLDOWN_MS - (now - (profile.lastPray || 0));
    if (wait > 0) {
      await reply(sock, remoteJid, msg, `🙏 *DOA SEDANG COOLDOWN*\nKamu baru saja berdoa. Bisa *.pray* lagi dalam *${formatCooldown(wait)}*.`);
      return true;
    }

    const bonusCoins = 400 + Math.floor(Math.random() * 501);
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastPray = now;
      p.coins += bonusCoins;
      p.xp += 10;
      advanceQuest(p, 'pray', todayStr());
    });

    await reply(sock, remoteJid, msg, `🙏 *BERKAH OWO!*\nKamu berdoa dengan khusyuk dan mendapat *+${formatCoins(bonusCoins)}* + *10 XP*!\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
    return true;
  }

  if (cmd === '.gacha' || cmd === '.crate') {
    if (profile.coins < CRATE_COST) {
      await reply(sock, remoteJid, msg, `🎁 *MYSTERY CRATE*\nHarga crate adalah *${formatCoins(CRATE_COST)}*, saldo dompetmu *${formatCoins(profile.coins)}*.`);
      return true;
    }

    const roll = Math.random();
    let rewardText = '';
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins -= CRATE_COST;
      if (roll < 0.4) {
        const rarity = CRATE_RARITIES[Math.floor(Math.random() * CRATE_RARITIES.length)];
        const animal = rollAnimalByRarity(rarity);
        p.zoo[animal.id] = (p.zoo[animal.id] || 0) + 1;
        markDiscovered(p, animal.id);
        p.xp += animal.xp;
        rewardText = `🐾 Hewan langka: *${animal.emoji} ${animal.name}* (*${animal.rarity}*) +${animal.xp} XP!`;
      } else if (roll < 0.75) {
        const bonusCoins = 60 + Math.floor(Math.random() * 141);
        p.coins += bonusCoins;
        rewardText = `🪙 Jackpot koin: *+${formatCoins(bonusCoins)}*!`;
      } else {
        const item = SHOP_ITEMS[Math.floor(Math.random() * SHOP_ITEMS.length)];
        const now = Date.now();
        if (!p.items) p.items = { shield: 0 };
        if (item.id === 'shield') p.items.shield = (p.items.shield || 0) + 1;
        if (item.id === 'charm') p.charmUntil = Math.max(p.charmUntil || 0, now) + 15 * 60_000;
        if (item.id === 'drink') p.energyUntil = Math.max(p.energyUntil || 0, now) + 10 * 60_000;
        if (item.id === 'xpboost') p.xpBoostUntil = Math.max(p.xpBoostUntil || 0, now) + 10 * 60_000;
        if (item.id === 'elixir') p.elixirUntil = Math.max(p.elixirUntil || 0, now) + 15 * 60_000;
        rewardText = `🎒 Item toko: ${item.emoji} *${item.name}*!`;
      }
      advanceQuest(p, 'play', todayStr());
    });

    await reply(sock, remoteJid, msg, `🎁 *MYSTERY CRATE DIBUKA!* (-${formatCoins(CRATE_COST)})\nKamu mendapatkan:\n${rewardText}\n\n💰 Saldo Dompet: *${formatCoins(updated.coins)}*`);
    return true;
  }

  return false;
}