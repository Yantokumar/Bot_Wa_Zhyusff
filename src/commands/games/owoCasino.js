import { SHOP_ITEMS, advanceQuest, markDiscovered, rollAnimalByRarity, updateOwoProfile } from '../../utils/owoStore.js';
import { parseBet, todayStr } from './owoShared.js';

const CRATE_COST = 120;
const CRATE_RARITIES = ['Rare', 'Rare', 'Rare', 'Epic', 'Epic', 'Mythic', 'Legendary'];

const PRAY_COOLDOWN_MS = 30 * 60_000;
const BET_COOLDOWN_MS = 3_000;
const BJ_EXPIRE_MS = 120_000;
const SLOT_SYMBOLS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];
const RPS_CHOICES = {
  batu: { label: '🪨 Batu', beats: 'gunting' },
  gunting: { label: '✂️ Gunting', beats: 'kertas' },
  kertas: { label: '📄 Kertas', beats: 'batu' },
};

const activeBlackjack = new Map();
const betCooldowns = new Map();

function checkBetCooldown(userKey) {
  const now = Date.now();
  const wait = BET_COOLDOWN_MS - (now - (betCooldowns.get(userKey) || 0));
  if (wait > 0) return Math.ceil(wait / 1000);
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
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '🃏 *BLACKJACK OWO*',
          `• Kartumu: ${formatHand(game.player)} (*${playerVal}*)`,
          `• Kartu Bandar: ${game.dealer[0].rank}${game.dealer[0].suit} 🂠`,
          '',
          '_Ketik *.hit* untuk tambah kartu atau *.stand* untuk berhenti._',
        ].join('\n'),
      },
      { quoted: msg }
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
    resultLine = `💥 *BUST!* Kamu kalah (-${game.bet.toLocaleString('id-ID')} 🪙)`;
  } else if (naturalBj) {
    net = Math.floor(game.bet * 1.5);
    resultLine = `🎉 *BLACKJACK!* (+${net.toLocaleString('id-ID')} 🪙)`;
  } else if (dealerVal > 21 || playerVal > dealerVal) {
    net = game.bet;
    resultLine = `🎉 *MENANG!* (+${net.toLocaleString('id-ID')} 🪙)`;
  } else if (playerVal === dealerVal) {
    resultLine = '🤝 *SERI (PUSH)!* Taruhan dikembalikan.';
  } else {
    net = -game.bet;
    resultLine = `😢 *KALAH!* (-${game.bet.toLocaleString('id-ID')} 🪙)`;
  }

  const updated = await updateOwoProfile(userKey, (p) => {
    p.coins = Math.max(0, p.coins + net);
    advanceQuest(p, 'play', todayStr());
  });

  await sock.sendMessage(
    remoteJid,
    {
      text: [
        '🃏 *HASIL BLACKJACK OWO*',
        `• Kartumu: ${formatHand(game.player)} (*${playerVal}*)`,
        `• Kartu Bandar: ${formatHand(game.dealer)} (*${dealerVal}*)`,
        '',
        resultLine,
        `Saldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      ].join('\n'),
    },
    { quoted: msg }
  );
}

export async function handleOwoCasino({ sock, remoteJid, msg, cmd, args, userKey, profile }) {
  if (cmd === '.slot' || cmd === '.cf' || cmd === '.coinflip' || cmd === '.dice' || cmd === '.dadu' || cmd === '.rps' || cmd === '.suit' || cmd === '.bj' || cmd === '.blackjack') {
    const waitSec = checkBetCooldown(userKey);
    if (waitSec > 0) {
      await sock.sendMessage(remoteJid, { text: `⏳ Pelan-pelan, tunggu *${waitSec} detik* sebelum bertaruh lagi.` }, { quoted: msg });
      return true;
    }
  }

  if (cmd === '.slot') {
    const bet = parseBet(args || '50', profile.coins);
    if (!bet || bet > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `Taruhan tidak valid atau koin kurang. Saldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.slot 100* atau *.slot all*` },
        { quoted: msg }
      );
      return true;
    }

    const r1 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
    const r2 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];
    const r3 = SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)];

    let multiplier = 0;
    if (r1 === r2 && r2 === r3) {
      multiplier = r1 === '7️⃣' ? 10 : 5;
    } else if (r1 === r2 || r2 === r3 || r1 === r3) {
      multiplier = 2;
    }

    const net = multiplier > 0 ? bet * (multiplier - 1) : -bet;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const status = multiplier > 0
      ? `🎉 *MENANG ${multiplier}×!* (+${(bet * (multiplier - 1)).toLocaleString('id-ID')} 🪙)`
      : `😢 *KALAH!* (-${bet.toLocaleString('id-ID')} 🪙)`;

    await sock.sendMessage(
      remoteJid,
      { text: `🎰 | ${r1} | ${r2} | ${r3} |\n\n${status}\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
      { quoted: msg }
    );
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
      await sock.sendMessage(
        remoteJid,
        { text: `Format: *.cf <h|t> <taruhan>*\nSaldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.cf h 100*` },
        { quoted: msg }
      );
      return true;
    }

    const result = Math.random() < 0.5 ? 'head' : 'tail';
    const win = pick === result;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + (win ? bet : -bet));
      advanceQuest(p, 'play', todayStr());
    });

    await sock.sendMessage(
      remoteJid,
      {
        text: `🪙 Hasil: *${result.toUpperCase()}*\n${win ? `🎉 Menang +${bet.toLocaleString('id-ID')} 🪙` : `😢 Kalah -${bet.toLocaleString('id-ID')} 🪙`}\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.dice' || cmd === '.dadu') {
    const bet = parseBet(args || '25', profile.coins);
    if (!bet || bet > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `Taruhan tidak valid atau koin kurang. Saldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.dice 50* atau *.dice all*` },
        { quoted: msg }
      );
      return true;
    }

    const p1 = 1 + Math.floor(Math.random() * 6);
    const p2 = 1 + Math.floor(Math.random() * 6);
    const b1 = 1 + Math.floor(Math.random() * 6);
    const b2 = 1 + Math.floor(Math.random() * 6);
    const playerSum = p1 + p2;
    const botSum = b1 + b2;

    const net = playerSum > botSum ? bet : playerSum < botSum ? -bet : 0;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const outcome = net > 0
      ? `🎉 *MENANG!* (+${bet.toLocaleString('id-ID')} 🪙)`
      : net < 0
        ? `😢 *KALAH!* (-${bet.toLocaleString('id-ID')} 🪙)`
        : '🤝 *SERI!* Taruhan dikembalikan.';

    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '🎲 *ADU DADU OWO*',
          `• Dadumu: [${p1}] + [${p2}] = *${playerSum}*`,
          `• Dadu Bot: [${b1}] + [${b2}] = *${botSum}*`,
          '',
          outcome,
          `Saldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.rps' || cmd === '.suit') {
    const [choiceRaw = '', betRaw = '25'] = (args || '').trim().split(/\s+/);
    const pick = choiceRaw.toLowerCase();
    const bet = parseBet(betRaw, profile.coins);
    if (!RPS_CHOICES[pick] || !bet || bet > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `Format: *.rps <batu|gunting|kertas> [taruhan]*\nSaldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.rps batu 50*` },
        { quoted: msg }
      );
      return true;
    }

    const keys = Object.keys(RPS_CHOICES);
    const botPick = keys[Math.floor(Math.random() * keys.length)];
    const net = pick === botPick ? 0 : RPS_CHOICES[pick].beats === botPick ? bet : -bet;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + net);
      advanceQuest(p, 'play', todayStr());
    });

    const outcome = net > 0
      ? `🎉 *MENANG!* (+${bet.toLocaleString('id-ID')} 🪙)`
      : net < 0
        ? `😢 *KALAH!* (-${bet.toLocaleString('id-ID')} 🪙)`
        : '🤝 *SERI!* Taruhan dikembalikan.';

    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '✊✌️🖐️ *SUIT OWO*',
          `• Kamu: ${RPS_CHOICES[pick].label}`,
          `• Bot: ${RPS_CHOICES[botPick].label}`,
          '',
          outcome,
          `Saldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.bj' || cmd === '.blackjack') {
    const bjKey = `${remoteJid}:${userKey}`;
    const existing = activeBlackjack.get(bjKey);
    if (existing && Date.now() <= existing.expiresAt) {
      await sock.sendMessage(remoteJid, { text: '🃏 Kamu masih punya sesi *.bj* yang aktif! Ketik *.hit* atau *.stand*.' }, { quoted: msg });
      return true;
    }
    if (existing) activeBlackjack.delete(bjKey);

    const bet = parseBet(args || '50', profile.coins);
    if (!bet || bet > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `Taruhan tidak valid atau koin kurang. Saldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.bj 50* atau *.bj all*` },
        { quoted: msg }
      );
      return true;
    }

    const game = {
      bet,
      expiresAt: Date.now() + BJ_EXPIRE_MS,
      player: [drawCard(), drawCard()],
      dealer: [drawCard(), drawCard()],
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
      await sock.sendMessage(
        remoteJid,
        { text: '🃏 Belum ada sesi Blackjack aktif (atau sesi sebelumnya kedaluwarsa 2 menit).\n_Ketik *.bj <taruhan>* untuk memulai permainan baru._' },
        { quoted: msg }
      );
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
      const mins = Math.ceil(wait / 60_000);
      await sock.sendMessage(
        remoteJid,
        { text: `🙏 Kamu baru saja berdoa. Bisa *.pray* lagi dalam *${mins} menit*.` },
        { quoted: msg }
      );
      return true;
    }

    const bonusCoins = 15 + Math.floor(Math.random() * 31);
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastPray = now;
      p.coins += bonusCoins;
      p.xp += 10;
      advanceQuest(p, 'pray', todayStr());
    });

    await sock.sendMessage(
      remoteJid,
      {
        text: `🙏 *BERKAH OWO!*\nKamu berdoa dengan khusyuk dan mendapat *+${bonusCoins} 🪙* + *10 XP*!\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.gacha' || cmd === '.crate') {
    if (profile.coins < CRATE_COST) {
      await sock.sendMessage(
        remoteJid,
        { text: `🎁 Harga *Mystery Crate* adalah *${CRATE_COST} 🪙*, saldomu *${profile.coins.toLocaleString('id-ID')} 🪙*.` },
        { quoted: msg }
      );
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
        rewardText = `🪙 Koin jackpot: *+${bonusCoins} 🪙*!`;
      } else {
        const item = SHOP_ITEMS[Math.floor(Math.random() * SHOP_ITEMS.length)];
        const now = Date.now();
        if (!p.items) p.items = { shield: 0 };
        if (item.id === 'shield') p.items.shield = (p.items.shield || 0) + 1;
        if (item.id === 'charm') p.charmUntil = Math.max(p.charmUntil || 0, now) + 15 * 60_000;
        if (item.id === 'drink') p.energyUntil = Math.max(p.energyUntil || 0, now) + 10 * 60_000;
        rewardText = `🎒 Item toko: ${item.emoji} *${item.name}*!`;
      }
      advanceQuest(p, 'play', todayStr());
    });

    await sock.sendMessage(
      remoteJid,
      {
        text: `🎁 *MYSTERY CRATE DIBUKA!* (-${CRATE_COST} 🪙)\nKamu mendapatkan:\n${rewardText}\n\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return true;
  }

  return false;
}
