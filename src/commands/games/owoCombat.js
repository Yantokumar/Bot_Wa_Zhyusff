import { extractTargetUsers } from '../../utils/groupAuth.js';
import { advanceQuest, getOwoProfile, resolveOwoTargetKey, updateOwoProfile } from '../../utils/owoStore.js';
import { formatCoins, formatCooldown, getTopTeam, progressBar, pruneExpiredMap, reply, todayStr } from './owoShared.js';

const BATTLE_COOLDOWN_MS = 15_000;
const ROB_COOLDOWN_MS = 15 * 60_000;
const BOSS_ATTACK_COOLDOWN_MS = 15_000;
const BOSS_EXPIRE_MS = 2 * 60 * 60_000;
const DUEL_EXPIRE_MS = 60_000;

const pendingDuels = new Map();
const activeBosses = new Map();

const BOSS_TEMPLATES = [
  { name: 'Naga Es Purba', emoji: '🐉❄️', maxHp: 800 },
  { name: 'Kraken Samudra', emoji: '🦑🌊', maxHp: 950 },
  { name: 'Golem Obsidian', emoji: '🗿🔥', maxHp: 1100 },
  { name: 'Raja Iblis Bayangan', emoji: '👹🌑', maxHp: 1250 },
];

export async function handleOwoCombat({ sock, remoteJid, msg, cmd, args, senderJid, userKey, profile }) {
  if (cmd === '.battle') {
    const now = Date.now();
    const wait = BATTLE_COOLDOWN_MS - (now - (profile.lastBattle || 0));
    if (wait > 0) {
      await reply(sock, remoteJid, msg, `⏳ *COOLDOWN BATTLE*\nTunggu *${formatCooldown(wait)}* sebelum bertarung lagi.`);
      return true;
    }

    const { team, basePower: playerPower, elixirActive } = getTopTeam(profile);
    if (team.length === 0) {
      await reply(sock, remoteJid, msg, '⚔️ *BELUM PUNYA HEWAN*\nKamu belum memiliki hewan untuk bertarung.\n_Ketik *.hunt* untuk menangkap hewan pertamamu!_');
      return true;
    }

    const enemyPower = Math.round(playerPower * (0.65 + Math.random() * 0.65));
    const win = playerPower >= enemyPower;
    const rewardCoins = win ? 900 + profile.level * 150 : 200;
    const rewardXp = win ? 60 : 15;

    const updated = await updateOwoProfile(userKey, (p) => {
      p.lastBattle = now;
      p.coins += rewardCoins;
      p.xp += rewardXp;
      if (win) {
        p.wins = (p.wins || 0) + 1;
        advanceQuest(p, 'battle', todayStr());
      }
    });

    const teamStr = team.map((a) => `${a.emoji} ${a.name}`).join(', ');
    const elixirTag = elixirActive ? ' 🧪(+20%)' : '';
    await reply(
      sock,
      remoteJid,
      msg,
      [
        '⚔️ *OWO BATTLE!*',
        `• Timmu: ${teamStr} (*${playerPower} PWR*${elixirTag})`,
        `• Lawan: Monster Liar (*${enemyPower} PWR*)`,
        '',
        win ? '🏆 *HASIL: MENANG!*' : '💥 *HASIL: KALAH!*',
        `• Hadiah: *+${formatCoins(rewardCoins)}* | *+${rewardXp} XP*`,
        `• Saldo Dompet: *${formatCoins(updated.coins)}*`,
      ].join('\n')
    );
    return true;
  }

  if (cmd === '.duel') {
    const targets = extractTargetUsers(msg, '');
    if (targets.length === 0) {
      await reply(sock, remoteJid, msg, '⚔️ *DUEL PVP OWO (.duel)*\nFormat: *.duel @user [taruhan]*\nContoh: *.duel @budi* atau *.duel @budi 100*');
      return true;
    }

    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await reply(sock, remoteJid, msg, '🙃 Tidak bisa menantang duel dirimu sendiri! Mention teman di grup.');
      return true;
    }

    const betToken = String(args || '').split(/\s+/).find((t) => /^\d+$/.test(t));
    const bet = betToken ? Number(betToken) : 0;
    if (bet < 0 || !Number.isInteger(bet)) {
      await reply(sock, remoteJid, msg, '⚠️ Nominal taruhan harus berupa angka bulat positif.');
      return true;
    }

    const myTeam = getTopTeam(profile);
    if (myTeam.team.length === 0) {
      await reply(sock, remoteJid, msg, '🐾 Kamu belum punya hewan untuk berduel! Ketik *.hunt* dulu.');
      return true;
    }

    const targetProfile = await getOwoProfile(targetKey);
    const targetTeam = getTopTeam(targetProfile);
    if (targetTeam.team.length === 0) {
      await reply(sock, remoteJid, msg, `🐾 @${targetKey} belum memiliki hewan untuk berduel.`, { mentions: [targetJid] });
      return true;
    }

    if (bet > 0 && (profile.coins < bet || targetProfile.coins < bet)) {
      await reply(sock, remoteJid, msg, `💸 Koin salah satu pemain tidak cukup untuk taruhan *${formatCoins(bet)}*.`);
      return true;
    }

    const now = Date.now();
    pruneExpiredMap(pendingDuels, (d) => now > d.expiresAt);
    pendingDuels.set(`${remoteJid}:${targetKey}`, {
      challengerKey: userKey,
      challengerJid: senderJid,
      targetKey,
      targetJid,
      bet,
      expiresAt: now + DUEL_EXPIRE_MS,
    });

    await reply(
      sock,
      remoteJid,
      msg,
      [
        '⚔️ *TANTANGAN DUEL OWO!*',
        `@${userKey} menantang @${targetKey} berduel!`,
        bet > 0 ? `💰 Taruhan: *${formatCoins(bet)}*` : '🎮 Mode: *Duel Persahabatan (+30 🪙 pemenang)*',
        '',
        `@${targetKey}, ketik *.acc* atau *.terima* dalam 60 detik untuk bertarung!`,
      ].join('\n'),
      { mentions: [senderJid, targetJid] }
    );
    return true;
  }

  if (cmd === '.acc' || cmd === '.terima') {
    const duelKey = `${remoteJid}:${userKey}`;
    const duel = pendingDuels.get(duelKey);
    if (!duel || Date.now() > duel.expiresAt) {
      pendingDuels.delete(duelKey);
      await reply(sock, remoteJid, msg, '📭 Tidak ada tantangan duel yang menunggu untukmu saat ini (atau sudah kedaluwarsa 60 detik).');
      return true;
    }
    pendingDuels.delete(duelKey);

    const p1 = await getOwoProfile(duel.challengerKey);
    const p2 = await getOwoProfile(duel.targetKey);
    if (duel.bet > 0 && (p1.coins < duel.bet || p2.coins < duel.bet)) {
      await reply(sock, remoteJid, msg, '⚠️ Duel dibatalkan karena koin salah satu pemain sudah tidak mencukupi taruhan.');
      return true;
    }

    const t1 = getTopTeam(p1);
    const t2 = getTopTeam(p2);
    const roll1 = Math.round(t1.basePower * (0.85 + Math.random() * 0.3));
    const roll2 = Math.round(t2.basePower * (0.85 + Math.random() * 0.3));
    const p1Wins = roll1 >= roll2;

    const winnerKey = p1Wins ? duel.challengerKey : duel.targetKey;
    const loserKey = p1Wins ? duel.targetKey : duel.challengerKey;
    const winnerJid = p1Wins ? duel.challengerJid : duel.targetJid;
    const coinPrize = duel.bet > 0 ? duel.bet : 30;

    await updateOwoProfile(winnerKey, (p) => {
      p.coins += coinPrize;
      p.xp += 50;
      p.wins = (p.wins || 0) + 1;
      advanceQuest(p, 'battle', todayStr());
    });
    await updateOwoProfile(loserKey, (p) => {
      if (duel.bet > 0) p.coins = Math.max(0, p.coins - duel.bet);
      p.xp += 15;
    });

    const teamStr1 = t1.team.map((a) => `${a.emoji} ${a.name}`).join(', ');
    const teamStr2 = t2.team.map((a) => `${a.emoji} ${a.name}`).join(', ');
    await reply(
      sock,
      remoteJid,
      msg,
      [
        '⚔️ *HASIL DUEL OWO!*',
        `• @${duel.challengerKey}: ${teamStr1} (*${roll1} PWR*)`,
        `• @${duel.targetKey}: ${teamStr2} (*${roll2} PWR*)`,
        '',
        `🏆 *PEMENANG:* @${winnerKey}! (*+${formatCoins(coinPrize)}* | *+50 XP*)`,
      ].join('\n'),
      { mentions: [duel.challengerJid, duel.targetJid, winnerJid] }
    );
    return true;
  }

  if (cmd === '.rob') {
    const now = Date.now();
    const wait = ROB_COOLDOWN_MS - (now - (profile.lastRob || 0));
    if (wait > 0) {
      await reply(sock, remoteJid, msg, `⏳ *POLISI BERPATROLI*\nTunggu *${formatCooldown(wait)}* sebelum mencoba *.rob* lagi.`);
      return true;
    }

    const targets = extractTargetUsers(msg, '');
    if (targets.length === 0) {
      await reply(sock, remoteJid, msg, '🥷 *COPET KOIN (.rob)*\nFormat: *.rob @user*\n_Peluang berhasil 45%. Jika gagal, kamu harus membayar denda ke target!_');
      return true;
    }
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await reply(sock, remoteJid, msg, '🙃 Tidak bisa mencopet dompetmu sendiri!');
      return true;
    }
    if (profile.coins < 1000) {
      await reply(sock, remoteJid, msg, `⚠️ Kamu butuh minimal *1.000 🪙* sebagai jaminan denda jika tertangkap! Saldomu saat ini *${formatCoins(profile.coins)}*.`);
      return true;
    }

    const targetProfile = await getOwoProfile(targetKey);
    if (targetProfile.coins < 2000) {
      await reply(sock, remoteJid, msg, `🪙 @${targetKey} terlalu miskin untuk dicopet (minimal punya 2.000 🪙 di dompet).`, { mentions: [targetJid] });
      return true;
    }

    if ((targetProfile.insuranceUntil || 0) > now) {
      await updateOwoProfile(userKey, (p) => { p.lastRob = now; });
      await reply(sock, remoteJid, msg, `🏦 *ASURANSI DOMPET AKTIF!*\n@${targetKey} dilindungi oleh *Asuransi Sultan*! Percobaan copetmu gagal total.`, { mentions: [targetJid] });
      return true;
    }

    if ((targetProfile.items?.shield || 0) > 0) {
      await updateOwoProfile(userKey, (p) => { p.lastRob = now; });
      await updateOwoProfile(targetKey, (p) => { p.items.shield = Math.max(0, (p.items?.shield || 0) - 1); });
      await reply(sock, remoteJid, msg, `🛡️ *PERISAI AKTIF!*\n@${targetKey} dilindungi oleh *Shield*! Perisainya hancur menahan aksimu.`, { mentions: [targetJid] });
      return true;
    }

    const success = Math.random() < 0.45;
    if (success) {
      const rate = 0.05 + Math.random() * 0.10;
      const stolen = Math.max(1000, Math.min(1_000_000, targetProfile.coins, Math.floor(targetProfile.coins * rate)));
      await updateOwoProfile(userKey, (p) => { p.lastRob = now; p.coins += stolen; });
      await updateOwoProfile(targetKey, (p) => { p.coins = Math.max(0, p.coins - stolen); });
      await reply(sock, remoteJid, msg, `🥷 *COPET BERHASIL!*\nKamu mengambil *+${formatCoins(stolen)}* dari dompet @${targetKey}!`, { mentions: [targetJid] });
      return true;
    }

    const fineRate = 0.05 + Math.random() * 0.10;
    const rawFine = Math.max(1000, Math.min(1_000_000, Math.floor(targetProfile.coins * fineRate)));
    const fine = Math.min(profile.coins, rawFine);
    await updateOwoProfile(userKey, (p) => { p.lastRob = now; p.coins = Math.max(0, p.coins - fine); });
    await updateOwoProfile(targetKey, (p) => { p.coins += fine; });
    await reply(sock, remoteJid, msg, `🚓 *TERTANGKAP BASAH!*\nKamu gagal mencopet @${targetKey} dan membayar denda *-${formatCoins(fine)}* kepadanya!`, { mentions: [targetJid] });
    return true;
  }

  if (cmd === '.boss') {
    const sub = String(args || '').trim().toLowerCase();
    let boss = activeBosses.get(remoteJid);

    if (sub === 'attack' || sub === 'serang' || sub === 'hit') {
      if (!boss) {
        await reply(sock, remoteJid, msg, '👹 Belum ada Boss Raid yang aktif di chat ini!\n_Ketik *.boss* terlebih dahulu untuk memunculkan Boss._');
        return true;
      }

      const now = Date.now();
      const lastAtk = boss.cooldowns.get(userKey) || 0;
      const wait = BOSS_ATTACK_COOLDOWN_MS - (now - lastAtk);
      if (wait > 0) {
        await reply(sock, remoteJid, msg, `⏳ *COOLDOWN SERANGAN*\nTunggu *${formatCooldown(wait)}* sebelum menyerang *${boss.name}* lagi.`);
        return true;
      }

      const { team, basePower } = getTopTeam(profile);
      if (team.length === 0) {
        await reply(sock, remoteJid, msg, '🐾 Kamu belum memiliki hewan untuk menyerang Boss!\n_Ketik *.hunt* dulu untuk membentuk tim._');
        return true;
      }

      const dmg = Math.max(15, Math.round(basePower * (0.8 + Math.random() * 0.4)));
      boss.cooldowns.set(userKey, now);
      boss.updatedAt = now;
      boss.hp = Math.max(0, boss.hp - dmg);
      const prev = boss.contributors.get(userKey) || { jid: senderJid, damage: 0 };
      boss.contributors.set(userKey, { jid: senderJid, damage: prev.damage + dmg });

      if (boss.hp > 0) {
        await reply(
          sock,
          remoteJid,
          msg,
          `⚔️ @${userKey} menyerang ${boss.emoji} *${boss.name}* sebesar *${dmg} DMG*!\n❤️ ${progressBar(boss.hp, boss.maxHp, 10)} *${boss.hp}/${boss.maxHp} HP*`,
          { mentions: [senderJid] }
        );
        return true;
      }

      activeBosses.delete(remoteJid);
      const entries = [...boss.contributors.entries()].sort((a, b) => b[1].damage - a[1].damage);
      const [mvpKey] = entries[0];
      const groupBonusCoins = Math.min(800, (entries.length - 1) * 200);
      const groupBonusXp = Math.min(30, (entries.length - 1) * 10);
      const rewardLines = [];
      const mentions = [];

      for (const [k, info] of entries) {
        const isMvp = k === mvpKey;
        const coins = 1200 + groupBonusCoins + (isMvp ? 1000 : 0);
        const xp = 40 + groupBonusXp + (isMvp ? 30 : 0);
        await updateOwoProfile(k, (p) => {
          p.coins += coins;
          p.xp += xp;
        });
        mentions.push(info.jid);
        rewardLines.push(`• @${k}: *${info.damage} DMG* ${isMvp ? '👑 *MVP*' : ''} (+${formatCoins(coins)}, +${xp} XP)`);
      }

      await reply(
        sock,
        remoteJid,
        msg,
        [
          '💥 *BOSS RAID KALAH!*',
          `${boss.emoji} *${boss.name}* tumbang oleh serangan terakhir @${userKey}!`,
          '',
          '*Hadiah Peserta:*',
          ...rewardLines,
        ].join('\n'),
        { mentions }
      );
      return true;
    }

    if (!boss) {
      const now = Date.now();
      pruneExpiredMap(activeBosses, (b) => now - (b.updatedAt || 0) > BOSS_EXPIRE_MS);
      const tpl = BOSS_TEMPLATES[Math.floor(Math.random() * BOSS_TEMPLATES.length)];
      boss = { ...tpl, hp: tpl.maxHp, updatedAt: now, contributors: new Map(), cooldowns: new Map() };
      activeBosses.set(remoteJid, boss);
    }

    await reply(
      sock,
      remoteJid,
      msg,
      [
        `👹 *BOSS RAID GRUP: ${boss.emoji} ${boss.name}*`,
        `❤️ ${progressBar(boss.hp, boss.maxHp, 10)} *${boss.hp}/${boss.maxHp} HP*`,
        `👥 Penyerang: *${boss.contributors.size} pemain*`,
        '',
        '_Ketik *.boss attack* untuk menyerang bersama!_',
      ].join('\n')
    );
    return true;
  }

  return false;
}
