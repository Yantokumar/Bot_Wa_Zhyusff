import { extractTargetUsers } from '../../utils/groupAuth.js';
import { advanceQuest, getOwoProfile, resolveOwoTargetKey, updateOwoProfile } from '../../utils/owoStore.js';
import { getTopTeam, todayStr } from './owoShared.js';

const BATTLE_COOLDOWN_MS = 15_000;
const ROB_COOLDOWN_MS = 15 * 60_000;
const BOSS_ATTACK_COOLDOWN_MS = 15_000;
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
      await sock.sendMessage(
        remoteJid,
        { text: `⏳ Tunggu *${Math.ceil(wait / 1000)} detik* sebelum bertarung lagi.` },
        { quoted: msg }
      );
      return true;
    }

    const { team, basePower: playerPower } = getTopTeam(profile);
    if (team.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '⚔️ *BELUM PUNYA HEWAN*\nKamu belum memiliki hewan untuk bertarung.\n_Ketik *.hunt* untuk menangkap hewan pertamamu!_' },
        { quoted: msg }
      );
      return true;
    }

    const enemyPower = Math.round(playerPower * (0.65 + Math.random() * 0.65));
    const win = playerPower >= enemyPower;
    const rewardCoins = win ? 120 + profile.level * 25 : 20;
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
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '⚔️ *OWO BATTLE!*',
          `Timmu: ${teamStr} (Power: *${playerPower}*)`,
          `Lawan: Monster Liar (Power: *${enemyPower}*)`,
          '',
          win ? '🏆 *MENANG!*' : '💥 *KALAH!*',
          `+${rewardCoins} 🪙 | +${rewardXp} XP (Saldo: *${updated.coins.toLocaleString('id-ID')} 🪙*)`,
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.duel') {
    const targets = extractTargetUsers(msg, '');
    if (targets.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '⚔️ *DUEL PVP OWO (.duel)*\nFormat: *.duel @user [taruhan]*\nContoh: *.duel @budi* atau *.duel @budi 100*' },
        { quoted: msg }
      );
      return true;
    }

    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: '🙃 Tidak bisa menantang duel dirimu sendiri! Mention teman di grup.' }, { quoted: msg });
      return true;
    }

    const betToken = (args || '').split(/\s+/).find((t) => /^\d+$/.test(t));
    const bet = betToken ? Number(betToken) : 0;
    if (bet < 0 || !Number.isInteger(bet)) {
      await sock.sendMessage(remoteJid, { text: '⚠️ Nominal taruhan harus berupa angka bulat positif.' }, { quoted: msg });
      return true;
    }

    const myTeam = getTopTeam(profile);
    if (myTeam.team.length === 0) {
      await sock.sendMessage(remoteJid, { text: '🐾 Kamu belum punya hewan untuk berduel! Ketik *.hunt* dulu.' }, { quoted: msg });
      return true;
    }

    const targetProfile = await getOwoProfile(targetKey);
    const targetTeam = getTopTeam(targetProfile);
    if (targetTeam.team.length === 0) {
      await sock.sendMessage(remoteJid, { text: `@${targetKey} belum memiliki hewan untuk berduel.`, mentions: [targetJid] }, { quoted: msg });
      return true;
    }

    if (bet > 0 && (profile.coins < bet || targetProfile.coins < bet)) {
      await sock.sendMessage(
        remoteJid,
        { text: `Koin salah satu pemain tidak cukup untuk taruhan *${bet.toLocaleString('id-ID')} 🪙*.` },
        { quoted: msg }
      );
      return true;
    }

    pendingDuels.set(`${remoteJid}:${targetKey}`, {
      challengerKey: userKey,
      challengerJid: senderJid,
      targetKey,
      targetJid,
      bet,
      expiresAt: Date.now() + DUEL_EXPIRE_MS,
    });

    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '⚔️ *TANTANGAN DUEL OWO!*',
          `@${userKey} menantang @${targetKey} berduel!`,
          bet > 0 ? `💰 Taruhan: *${bet.toLocaleString('id-ID')} 🪙*` : '🎮 Mode: *Duel Persahabatan (+30 🪙 pemenang)*',
          '',
          `@${targetKey}, ketik *.acc* atau *.terima* dalam 60 detik untuk bertarung!`,
        ].join('\n'),
        mentions: [senderJid, targetJid],
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.acc' || cmd === '.terima') {
    const duelKey = `${remoteJid}:${userKey}`;
    const duel = pendingDuels.get(duelKey);
    if (!duel || Date.now() > duel.expiresAt) {
      pendingDuels.delete(duelKey);
      await sock.sendMessage(remoteJid, { text: '📭 Tidak ada tantangan duel yang menunggu untukmu saat ini (atau sudah kedaluwarsa 60 detik).' }, { quoted: msg });
      return true;
    }
    pendingDuels.delete(duelKey);

    const p1 = await getOwoProfile(duel.challengerKey);
    const p2 = await getOwoProfile(duel.targetKey);
    if (duel.bet > 0 && (p1.coins < duel.bet || p2.coins < duel.bet)) {
      await sock.sendMessage(remoteJid, { text: '⚠️ Duel dibatalkan karena koin salah satu pemain sudah tidak mencukupi taruhan.' }, { quoted: msg });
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
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          '⚔️ *HASIL DUEL OWO!*',
          `• @${duel.challengerKey}: ${teamStr1} (Power: *${roll1}*)`,
          `• @${duel.targetKey}: ${teamStr2} (Power: *${roll2}*)`,
          '',
          `🏆 Pemenang: @${winnerKey}! (+${coinPrize.toLocaleString('id-ID')} 🪙 | +50 XP)`,
        ].join('\n'),
        mentions: [duel.challengerJid, duel.targetJid, winnerJid],
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.rob') {
    const now = Date.now();
    const wait = ROB_COOLDOWN_MS - (now - (profile.lastRob || 0));
    if (wait > 0) {
      await sock.sendMessage(
        remoteJid,
        { text: `⏳ Polisi masih berpatroli! Coba *.rob* lagi dalam *${Math.ceil(wait / 60_000)} menit*.` },
        { quoted: msg }
      );
      return true;
    }

    const targets = extractTargetUsers(msg, '');
    if (targets.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '🥷 *COPET KOIN (.rob)*\nFormat: *.rob @user*\n_Peluang berhasil 45%. Jika gagal, kamu harus membayar denda ke target!_' },
        { quoted: msg }
      );
      return true;
    }
    const targetJid = targets[0];
    const targetKey = await resolveOwoTargetKey({ sock, remoteJid, targetJid });
    if (targetKey === userKey) {
      await sock.sendMessage(remoteJid, { text: '🙃 Tidak bisa mencopet dompetmu sendiri!' }, { quoted: msg });
      return true;
    }

    if (profile.coins < 30) {
      await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Kamu butuh minimal *30 🪙* sebagai jaminan denda jika tertangkap! Saldomu saat ini *${profile.coins} 🪙*.` },
        { quoted: msg }
      );
      return true;
    }

    const targetProfile = await getOwoProfile(targetKey);
    if (targetProfile.coins < 50) {
      await sock.sendMessage(remoteJid, { text: `@${targetKey} terlalu miskin untuk dicopet (minimal 50 🪙).`, mentions: [targetJid] }, { quoted: msg });
      return true;
    }

    if ((targetProfile.items?.shield || 0) > 0) {
      await updateOwoProfile(userKey, (p) => { p.lastRob = now; });
      await updateOwoProfile(targetKey, (p) => { p.items.shield = Math.max(0, (p.items?.shield || 0) - 1); });
      await sock.sendMessage(
        remoteJid,
        {
          text: `🛡️ *GAGAL!* @${targetKey} dilindungi oleh *Shield*! Perisainya hancur menahan aksimu.`,
          mentions: [targetJid],
        },
        { quoted: msg }
      );
      return true;
    }

    const success = Math.random() < 0.45;
    if (success) {
      const rate = 0.1 + Math.random() * 0.1;
      const stolen = Math.max(10, Math.min(250, Math.floor(targetProfile.coins * rate)));
      await updateOwoProfile(userKey, (p) => { p.lastRob = now; p.coins += stolen; });
      await updateOwoProfile(targetKey, (p) => { p.coins = Math.max(0, p.coins - stolen); });
      await sock.sendMessage(
        remoteJid,
        { text: `🥷 *BERHASIL!* Kamu mencopet *+${stolen.toLocaleString('id-ID')} 🪙* dari @${targetKey}!`, mentions: [targetJid] },
        { quoted: msg }
      );
      return true;
    }

    const fine = Math.min(profile.coins, 25 + Math.floor(Math.random() * 36));
    await updateOwoProfile(userKey, (p) => { p.lastRob = now; p.coins = Math.max(0, p.coins - fine); });
    await updateOwoProfile(targetKey, (p) => { p.coins += fine; });
    await sock.sendMessage(
      remoteJid,
      {
        text: `🚓 *TERTANGKAP!* Kamu gagal mencopet @${targetKey} dan membayar denda *-${fine.toLocaleString('id-ID')} 🪙* kepadanya!`,
        mentions: [targetJid],
      },
      { quoted: msg }
    );
    return true;
  }

  if (cmd === '.boss') {
    const sub = String(args || '').trim().toLowerCase();
    let boss = activeBosses.get(remoteJid);

    if (sub === 'attack' || sub === 'serang' || sub === 'hit') {
      if (!boss) {
        await sock.sendMessage(
          remoteJid,
          { text: '👹 Belum ada Boss Raid yang aktif di chat ini!\n_Ketik *.boss* terlebih dahulu untuk memunculkan Boss._' },
          { quoted: msg }
        );
        return true;
      }

      const now = Date.now();
      const lastAtk = boss.cooldowns.get(userKey) || 0;
      const wait = BOSS_ATTACK_COOLDOWN_MS - (now - lastAtk);
      if (wait > 0) {
        await sock.sendMessage(
          remoteJid,
          { text: `⏳ Tunggu *${Math.ceil(wait / 1000)} detik* sebelum menyerang *${boss.name}* lagi.` },
          { quoted: msg }
        );
        return true;
      }

      const { team, basePower } = getTopTeam(profile);
      if (team.length === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: '🐾 Kamu belum memiliki hewan untuk menyerang Boss!\n_Ketik *.hunt* dulu untuk membentuk tim._' },
          { quoted: msg }
        );
        return true;
      }

      const dmg = Math.max(15, Math.round(basePower * (0.8 + Math.random() * 0.4)));
      boss.cooldowns.set(userKey, now);
      boss.hp = Math.max(0, boss.hp - dmg);
      const prev = boss.contributors.get(userKey) || { jid: senderJid, damage: 0 };
      boss.contributors.set(userKey, { jid: senderJid, damage: prev.damage + dmg });

      if (boss.hp > 0) {
        await sock.sendMessage(
          remoteJid,
          {
            text: `⚔️ @${userKey} menyerang ${boss.emoji} *${boss.name}* sebesar *${dmg} DMG*!\n❤️ HP Boss tersisa: *${boss.hp}/${boss.maxHp}*`,
            mentions: [senderJid],
          },
          { quoted: msg }
        );
        return true;
      }

      activeBosses.delete(remoteJid);
      const entries = [...boss.contributors.entries()].sort((a, b) => b[1].damage - a[1].damage);
      const [mvpKey] = entries[0];
      const groupBonusCoins = Math.min(60, (entries.length - 1) * 15);
      const groupBonusXp = Math.min(30, (entries.length - 1) * 10);
      const rewardLines = [];
      const mentions = [];

      for (const [k, info] of entries) {
        const isMvp = k === mvpKey;
        const coins = 60 + groupBonusCoins + (isMvp ? 60 : 0);
        const xp = 40 + groupBonusXp + (isMvp ? 30 : 0);
        await updateOwoProfile(k, (p) => {
          p.coins += coins;
          p.xp += xp;
        });
        mentions.push(info.jid);
        rewardLines.push(`• @${k}: ${info.damage} DMG ${isMvp ? '👑 *MVP*' : ''} (+${coins} 🪙, +${xp} XP)`);
      }

      await sock.sendMessage(
        remoteJid,
        {
          text: [
            '💥 *BOSS RAID KALAH!*',
            `${boss.emoji} *${boss.name}* berhasil ditumbangkan oleh serangan terakhir @${userKey}!`,
            '',
            '*Hadiah Peserta:*',
            ...rewardLines,
          ].join('\n'),
          mentions,
        },
        { quoted: msg }
      );
      return true;
    }

    if (!boss) {
      const tpl = BOSS_TEMPLATES[Math.floor(Math.random() * BOSS_TEMPLATES.length)];
      boss = { ...tpl, hp: tpl.maxHp, contributors: new Map(), cooldowns: new Map() };
      activeBosses.set(remoteJid, boss);
    }

    await sock.sendMessage(
      remoteJid,
      {
        text: [
          `👹 *BOSS RAID GRUP: ${boss.emoji} ${boss.name}*`,
          `❤️ HP: *${boss.hp}/${boss.maxHp}*`,
          `👥 Penyerang: *${boss.contributors.size} pemain*`,
          '',
          '_Ketik *.boss attack* untuk menyerang bersama!_',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return true;
  }

  return false;
}
