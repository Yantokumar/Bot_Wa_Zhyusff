import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  ANIMAL_MAP,
  getOwoProfile,
  getOwoUserKey,
  getTopOwoProfiles,
  rollAnimal,
  updateOwoProfile,
} from '../../utils/owoStore.js';

const HUNT_COOLDOWN_MS = 10_000;
const BATTLE_COOLDOWN_MS = 15_000;
const SLOT_SYMBOLS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseBet(raw, maxCoins) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'all') return Math.min(maxCoins, 50_000);
  const n = Number(s);
  if (!Number.isInteger(n) || n <= 0) return 0;
  return n;
}

export async function handleOwoGame({ sock, remoteJid, msg, cmd, args, senderJid }) {
  const userKey = getOwoUserKey(senderJid, msg);
  const name = msg.pushName || userKey;
  const profile = await getOwoProfile(userKey, name);

  if (cmd === '.cash' || cmd === '.dompet') {
    const needXp = profile.level * 100;
    const totalAnimals = Object.values(profile.zoo).reduce((a, b) => a + b, 0);
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `💰 *DOMPET OWO — ${profile.name}*`,
          `• *Koin:* ${profile.coins.toLocaleString('id-ID')} 🪙`,
          `• *Level:* ${profile.level} (XP: ${profile.xp}/${needXp})`,
          `• *Streak Daily:* ${profile.streak} hari`,
          `• *Koleksi Hewan:* ${totalAnimals} ekor`,
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.daily') {
    const today = todayStr();
    if (profile.lastDaily === today) {
      await sock.sendMessage(
        remoteJid,
        { text: '⏳ Kamu sudah klaim *.daily* hari ini. Kembali lagi besok!' },
        { quoted: msg }
      );
      return;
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
      {
        text: `🎁 *DAILY CLAIM!*\n+${reward.toLocaleString('id-ID')} 🪙 (Streak: *${updated.streak} hari*)\nSaldo sekarang: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.hunt' || cmd === '.berburu') {
    const now = Date.now();
    const wait = HUNT_COOLDOWN_MS - (now - (profile.lastHunt || 0));
    if (wait > 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `⏳ Istirahat sebentar, berburu lagi dalam *${Math.ceil(wait / 1000)} detik*.` },
        { quoted: msg }
      );
      return;
    }

    const found = rollAnimal();
    const prevLevel = profile.level;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastHunt = now;
      p.zoo[found.id] = (p.zoo[found.id] || 0) + 1;
      p.xp += found.xp;
    });

    const lvlNote = updated.level > prevLevel ? `\n🎉 *LEVEL UP!* Sekarang Level *${updated.level}*!` : '';
    await sock.sendMessage(
      remoteJid,
      {
        text: `🏹 *BERHASIL BERBURU!*\nKamu menangkap *${found.emoji} ${found.name}* (*${found.rarity}*)\n+${found.xp} XP | Harga jual: ${found.price} 🪙${lvlNote}`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.zoo') {
    const entries = Object.entries(profile.zoo).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '🐾 Kebun binatangmu masih kosong. Ketik *.hunt* untuk berburu!' },
        { quoted: msg }
      );
      return;
    }

    const lines = entries.map(([id, qty]) => {
      const a = ANIMAL_MAP[id];
      return a ? `${a.emoji} *${a.name}* (${a.rarity}) ×${qty} — ${a.price} 🪙` : `${id} ×${qty}`;
    });
    await sock.sendMessage(
      remoteJid,
      {
        text: `🐾 *KOLEKSI HEWAN (${profile.name})*\n\n${lines.join('\n')}\n\n_Ketik *.sell all* atau *.sell <nama>* untuk menjual._`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.sell') {
    const target = (args || '').trim().toLowerCase();
    if (!target) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Contoh: *.sell all* atau *.sell ayam*' },
        { quoted: msg }
      );
      return;
    }

    let earned = 0;
    let soldCount = 0;

    if (target === 'all') {
      for (const [id, qty] of Object.entries(profile.zoo)) {
        const a = ANIMAL_MAP[id];
        if (a && qty > 0) {
          earned += a.price * qty;
          soldCount += qty;
        }
      }
      if (soldCount === 0) {
        await sock.sendMessage(remoteJid, { text: 'Tidak ada hewan untuk dijual.' }, { quoted: msg });
        return;
      }
      const updated = await updateOwoProfile(userKey, (p) => {
        p.zoo = {};
        p.coins += earned;
      });
      await sock.sendMessage(
        remoteJid,
        { text: `💸 Menjual *${soldCount} hewan* seharga *+${earned.toLocaleString('id-ID')} 🪙*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
        { quoted: msg }
      );
      return;
    }

    const animal = ANIMAL_MAP[target];
    const qty = animal ? profile.zoo[animal.id] || 0 : 0;
    if (!animal || qty <= 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `Kamu tidak memiliki hewan *${target}* di *.zoo*.` },
        { quoted: msg }
      );
      return;
    }

    earned = animal.price * qty;
    const updated = await updateOwoProfile(userKey, (p) => {
      delete p.zoo[animal.id];
      p.coins += earned;
    });
    await sock.sendMessage(
      remoteJid,
      { text: `💸 Menjual *${qty}× ${animal.emoji} ${animal.name}* seharga *+${earned.toLocaleString('id-ID')} 🪙*\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*` },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.battle') {
    const now = Date.now();
    const wait = BATTLE_COOLDOWN_MS - (now - (profile.lastBattle || 0));
    if (wait > 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `⏳ Tunggu *${Math.ceil(wait / 1000)} detik* sebelum bertarung lagi.` },
        { quoted: msg }
      );
      return;
    }

    const owned = Object.entries(profile.zoo)
      .filter(([, qty]) => qty > 0)
      .map(([id]) => ANIMAL_MAP[id])
      .filter(Boolean)
      .sort((a, b) => b.power - a.power);

    if (owned.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Kamu belum punya hewan untuk bertarung! Ketik *.hunt* dulu.' },
        { quoted: msg }
      );
      return;
    }

    const team = owned.slice(0, 3);
    const playerPower = team.reduce((s, a) => s + a.power, 0) + profile.level * 10;
    const enemyPower = Math.round(playerPower * (0.65 + Math.random() * 0.65));
    const win = playerPower >= enemyPower;
    const rewardCoins = win ? 120 + profile.level * 25 : 20;
    const rewardXp = win ? 60 : 15;

    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastBattle = now;
      p.coins += rewardCoins;
      p.xp += rewardXp;
    });

    const teamStr = team.map((a) => `${a.emoji} ${a.name}`).join(', ');
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `⚔️ *OWO BATTLE!*`,
          `Timmu: ${teamStr} (Power: *${playerPower}*)`,
          `Lawan: Monster Liar (Power: *${enemyPower}*)`,
          '',
          win ? '🏆 *MENANG!*' : '💥 *KALAH!*',
          `+${rewardCoins} 🪙 | +${rewardXp} XP (Saldo: *${updated.coins.toLocaleString('id-ID')} 🪙*)`,
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.slot') {
    const bet = parseBet(args || '50', profile.coins);
    if (!bet || bet > profile.coins) {
      await sock.sendMessage(
        remoteJid,
        { text: `Taruhan tidak valid atau koin kurang. Saldo: *${profile.coins.toLocaleString('id-ID')} 🪙*\nContoh: *.slot 100* atau *.slot all*` },
        { quoted: msg }
      );
      return;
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
    });

    const status = multiplier > 0
      ? `🎉 *MENANG ${multiplier}×!* (+${(bet * (multiplier - 1)).toLocaleString('id-ID')} 🪙)`
      : `😢 *KALAH!* (-${bet.toLocaleString('id-ID')} 🪙)`;

    await sock.sendMessage(
      remoteJid,
      {
        text: `🎰 | ${r1} | ${r2} | ${r3} |\n\n${status}\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return;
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
      return;
    }

    const result = Math.random() < 0.5 ? 'head' : 'tail';
    const win = pick === result;
    const updated = await updateOwoProfile(userKey, (p) => {
      p.coins = Math.max(0, p.coins + (win ? bet : -bet));
    });

    await sock.sendMessage(
      remoteJid,
      {
        text: `🪙 Hasil: *${result.toUpperCase()}*\n${win ? `🎉 Menang +${bet.toLocaleString('id-ID')} 🪙` : `😢 Kalah -${bet.toLocaleString('id-ID')} 🪙`}\nSaldo: *${updated.coins.toLocaleString('id-ID')} 🪙*`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.give') {
    const targets = extractTargetUsers(msg, '');
    const amountStr = args.split(/\s+/).find((t) => /^\d+$/.test(t));
    const amount = Number(amountStr || 0);

    if (targets.length === 0 || !Number.isInteger(amount) || amount <= 0) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Format: *.give @user <jumlah>*\nContoh: *.give @budi 200*' },
        { quoted: msg }
      );
      return;
    }

    if (amount > profile.coins) {
      await sock.sendMessage(remoteJid, { text: 'Saldo koinmu tidak cukup.' }, { quoted: msg });
      return;
    }

    const targetJid = targets[0];
    const targetKey = getOwoUserKey(targetJid);
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: 'Tidak bisa transfer koin ke diri sendiri.' }, { quoted: msg });
      return;
    }

    await updateOwoProfile(userKey, (p) => { p.coins -= amount; });
    await updateOwoProfile(targetKey, (p) => { p.coins += amount; });

    await sock.sendMessage(
      remoteJid,
      {
        text: `🤝 Berhasil mengirim *${amount.toLocaleString('id-ID')} 🪙* ke @${targetKey}!`,
        mentions: [targetJid],
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.topkoin') {
    const top = await getTopOwoProfiles(10);
    if (top.length === 0) {
      await sock.sendMessage(remoteJid, { text: 'Belum ada pemain OwO.' }, { quoted: msg });
      return;
    }
    const lines = top.map(
      (p, i) => `${i + 1}. *${p.name}* — ${p.coins.toLocaleString('id-ID')} 🪙 (Lv.${p.level})`
    );
    await sock.sendMessage(
      remoteJid,
      { text: `🏆 *TOP KOIN OWO*\n\n${lines.join('\n')}` },
      { quoted: msg }
    );
  }
}
