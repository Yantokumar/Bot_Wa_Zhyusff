import { readFileSync } from 'node:fs';
import { reactMessage } from '../../utils/message.js';
import { getOwoUserKey, updateOwoProfile } from '../../utils/owoStore.js';
import { ensureAllowedGameGroup } from './owoShared.js';
import { EMOJI_BANK } from './quizBanks.js';

export const TEBAK_KATA_BANK = JSON.parse(
  readFileSync(new URL('./tebakkataBank.json', import.meta.url), 'utf8')
);
export const BTS_BANK_BY_DIFFICULTY = JSON.parse(
  readFileSync(new URL('./btsBank.json', import.meta.url), 'utf8')
);

const GAME_TIMEOUT_MS = 60_000;
const QUIZ_REWARD_COINS = 50;
const QUIZ_REWARD_XP = 25;
const BTS_DIFFICULTIES = {
  mudah: { label: 'Mudah', coins: 30, xp: 15 },
  normal: { label: 'Normal', coins: 50, xp: 25 },
  susah: { label: 'Susah', coins: 100, xp: 50 },
};

const activeGames = new Map();
const usedTrackers = {
  tebakkata: new Map(),
  susunkata: new Map(),
  lengkapikata: new Map(),
  tebakemoji: new Map(),
  bts: new Map(),
};

export function normalizeGuess(text = '') {
  return String(text).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function scrambleWord(word) {
  const letters = word.replace(/\s+/g, '').split('');
  if (letters.length <= 1) return word.toUpperCase();
  for (let attempt = 0; attempt < 8; attempt++) {
    const arr = [...letters];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    const res = arr.join('').toUpperCase();
    if (res !== word.replace(/\s+/g, '').toUpperCase()) return res;
  }
  return letters.reverse().join('').toUpperCase();
}

export function maskWord(word) {
  const chars = String(word || '').toUpperCase().split('');
  const letterIndices = [];
  for (let i = 0; i < chars.length; i++) {
    if (/[A-Z0-9]/.test(chars[i])) letterIndices.push(i);
  }
  if (letterIndices.length <= 2) {
    return chars.map((ch, idx) => (idx > 0 && /[A-Z0-9]/.test(ch) ? '_' : ch)).join(' ');
  }
  const hideCount = Math.max(1, Math.min(letterIndices.length - 1, Math.round(letterIndices.length * 0.55)));
  const pool = letterIndices.slice(1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const hideSet = new Set(pool.slice(0, hideCount));
  return chars.map((ch, i) => (ch === ' ' ? '  ' : hideSet.has(i) ? '_' : ch)).join(' ');
}

export function pickNextQuestion(chatId, bank = TEBAK_KATA_BANK, tracker = usedTrackers.tebakkata) {
  let used = tracker.get(chatId);
  if (!used || used.size >= bank.length) {
    used = new Set();
    tracker.set(chatId, used);
  }

  const available = [];
  for (let i = 0; i < bank.length; i++) {
    if (!used.has(i)) available.push(i);
  }

  const pickedIdx = available[Math.floor(Math.random() * available.length)];
  used.add(pickedIdx);
  return bank[pickedIdx];
}

function extractFirstArg(args) {
  if (Array.isArray(args)) return String(args[0] || '').trim().toLowerCase();
  return String(args || '').trim().split(/\s+/)[0].toLowerCase();
}

function buildQuestionPayload(cmd, remoteJid, args = '') {
  if (cmd === '.lengkapikata') {
    const picked = pickNextQuestion(remoteJid, TEBAK_KATA_BANK, usedTrackers.lengkapikata);
    const masked = maskWord(picked.answer);
    return {
      label: '.lengkapikata',
      answer: picked.answer,
      aliases: [],
      text: [
        '🧩 *LENGKAPI KATA* (Waktu: 1 menit)',
        '',
        `Kata: *${masked}*`,
        `💡 Petunjuk: ${picked.clues?.[0] || '-'}`,
        '',
        '_Langsung ketik jawaban lengkapmu di chat (tanpa titik), atau ketik *.nyerah*._',
      ].join('\n'),
    };
  }

  if (cmd === '.susunkata') {
    const picked = pickNextQuestion(remoteJid, TEBAK_KATA_BANK, usedTrackers.susunkata);
    const scrambled = scrambleWord(picked.answer);
    return {
      label: '.susunkata',
      answer: picked.answer,
      aliases: [],
      text: [
        '🔤 *SUSUN KATA* (Waktu: 1 menit)',
        '',
        `Acak huruf: *${scrambled}*`,
        `💡 Petunjuk: ${picked.clues?.[0] || '-'}`,
        '',
        '_Langsung ketik jawabanmu di chat (tanpa titik), atau ketik *.nyerah*._',
      ].join('\n'),
    };
  }

  if (cmd === '.tebakemoji') {
    const picked = pickNextQuestion(remoteJid, EMOJI_BANK, usedTrackers.tebakemoji);
    return {
      label: '.tebakemoji',
      answer: picked.answer,
      aliases: picked.aliases || [],
      text: [
        '😎 *TEBAK EMOJI* (Waktu: 1 menit)',
        '',
        `Emoji: ${picked.emoji}`,
        `💡 Petunjuk: ${picked.hint}`,
        '',
        '_Langsung ketik jawabanmu di chat (tanpa titik), atau ketik *.nyerah*._',
      ].join('\n'),
    };
  }

  if (cmd === '.bts') {
    const raw = extractFirstArg(args);
    const difficulty = BTS_DIFFICULTIES[raw] ? raw : 'normal';
    const diffMeta = BTS_DIFFICULTIES[difficulty];
    const bank = BTS_BANK_BY_DIFFICULTY[difficulty] || BTS_BANK_BY_DIFFICULTY.normal;
    const picked = pickNextQuestion(`${remoteJid}:${difficulty}`, bank, usedTrackers.bts);
    return {
      label: `.bts ${difficulty}`,
      answer: picked.answer,
      aliases: picked.aliases || [],
      coinsReward: diffMeta.coins,
      xpReward: diffMeta.xp,
      text: [
        `💜 *KUIS BTS (ARMY) — ${diffMeta.label}* (Waktu: 1 menit)`,
        `🏆 Hadiah: +${diffMeta.coins} 🪙 | +${diffMeta.xp} XP`,
        '',
        `❓ ${picked.question}`,
        '',
        '_Level: .bts mudah | .bts normal | .bts susah_',
        '_Langsung ketik jawabanmu di chat (tanpa titik), atau ketik *.nyerah*._',
      ].join('\n'),
    };
  }

  const picked = pickNextQuestion(remoteJid, TEBAK_KATA_BANK, usedTrackers.tebakkata);
  return {
    label: '.tebakkata',
    answer: picked.answer,
    aliases: [],
    text: [
      '🎮 *TEBAK KATA* (Waktu: 1 menit)',
      '',
      '*Ciri-ciri:*',
      ...picked.clues.map((c, i) => `${i + 1}. ${c}`),
      '',
      '_Langsung ketik jawabanmu di chat (tanpa titik), atau ketik *.nyerah*._',
    ].join('\n'),
  };
}

export async function handleTebakKata({ sock, remoteJid, msg, cmd, args = '', senderJid = '' }) {
  if (!(await ensureAllowedGameGroup(sock, remoteJid, msg, senderJid))) {
    return;
  }

  if (cmd === '.nyerah') {
    const game = activeGames.get(remoteJid);
    if (!game) {
      await sock.sendMessage(
        remoteJid,
        { text: '🏳️ Tidak ada sesi kuis yang sedang berlangsung di chat ini.\n_Mulai kuis dengan *.tebakkata*, *.susunkata*, *.tebakemoji*, atau *.bts*._' },
        { quoted: msg }
      );
      return;
    }
    clearTimeout(game.timer);
    activeGames.delete(remoteJid);
    await sock.sendMessage(
      remoteJid,
      { text: `🏳️ Game dihentikan. Jawaban yang benar adalah: *${game.answer.toUpperCase()}*` },
      { quoted: msg }
    );
    return;
  }

  if (activeGames.has(remoteJid)) {
    const cur = activeGames.get(remoteJid);
    await sock.sendMessage(
      remoteJid,
      { text: `⏳ Masih ada soal *${cur.label}* yang aktif di chat ini! Jawab dulu atau ketik *.nyerah*.` },
      { quoted: msg }
    );
    return;
  }

  const firstArg = extractFirstArg(args);
  if (cmd === '.bts' && firstArg && !BTS_DIFFICULTIES[firstArg]) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Tingkat kesulitan *.bts* tersedia: `mudah`, `normal`, atau `susah`.\nContoh: `.bts mudah`, `.bts normal`, `.bts susah`' },
      { quoted: msg }
    );
    return;
  }

  const payload = buildQuestionPayload(cmd, remoteJid, args);
  const timer = setTimeout(async () => {
    const current = activeGames.get(remoteJid);
    if (!current || current.answer !== payload.answer) return;
    activeGames.delete(remoteJid);
    try {
      await sock.sendMessage(remoteJid, {
        text: `⏱️ *Waktu habis (1 menit)!*\nJawaban yang benar adalah: *${payload.answer.toUpperCase()}*`,
      });
    } catch {
      // Abaikan jika gagal mengirim notifikasi timeout
    }
  }, GAME_TIMEOUT_MS);

  activeGames.set(remoteJid, {
    label: payload.label,
    answer: payload.answer,
    aliases: payload.aliases,
    coinsReward: payload.coinsReward ?? QUIZ_REWARD_COINS,
    xpReward: payload.xpReward ?? QUIZ_REWARD_XP,
    timer,
  });

  await sock.sendMessage(remoteJid, { text: payload.text }, { quoted: msg });
}

export async function handleGameAnswer({ sock, remoteJid, msg, text, senderJid }) {
  if (!text || text.startsWith('.')) return false;
  const game = activeGames.get(remoteJid);
  if (!game) return false;

  const guess = normalizeGuess(text);
  const validAnswers = [game.answer, ...(game.aliases || [])].map(normalizeGuess);
  if (!validAnswers.includes(guess)) {
    return false;
  }

  clearTimeout(game.timer);
  activeGames.delete(remoteJid);
  await reactMessage(sock, remoteJid, msg, '🎉');

  const coinsReward = game.coinsReward ?? QUIZ_REWARD_COINS;
  const xpReward = game.xpReward ?? QUIZ_REWARD_XP;

  const userKey = getOwoUserKey(senderJid, msg);
  const updated = await updateOwoProfile(userKey, (p) => {
    if (msg.pushName) p.name = msg.pushName;
    p.coins += coinsReward;
    p.xp += xpReward;
  });

  const tag = `@${senderJid.split(':')[0].split('@')[0]}`;
  await sock.sendMessage(
    remoteJid,
    {
      text: [
        `🎉 *BENAR!* ${tag} menjawab tepat: *${game.answer.toUpperCase()}*!`,
        `🏆 Hadiah: *+${coinsReward} 🪙* | *+${xpReward} XP*`,
        `💰 Saldo Dompet: *${updated.coins.toLocaleString('id-ID')} 🪙* (Lv.${updated.level})`,
      ].join('\n'),
      mentions: [senderJid],
    },
    { quoted: msg }
  );
  return true;
}
