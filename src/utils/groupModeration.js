import { clearAfk, formatAfkDuration, getAfk } from './afkStore.js';
import { getGroupStatus, isGroupJid } from './groupAuth.js';
import { getAllGroupSettings, getGroupSettings } from './groupStore.js';
import { issueGroupWarn } from './groupWarn.js';
import { unwrapMessage } from './message.js';

const SPAM_WINDOW_MS = 5000;
const SPAM_MAX_MESSAGES = 5;
const spamTracker = new Map();
const lastScheduleRun = new Map();

function isSpamming(groupJid, senderJid) {
  const key = `${groupJid}:${senderJid}`;
  const now = Date.now();
  const timestamps = (spamTracker.get(key) || []).filter((ts) => now - ts <= SPAM_WINDOW_MS);
  timestamps.push(now);
  spamTracker.set(key, timestamps);

  if (timestamps.length >= SPAM_MAX_MESSAGES) {
    spamTracker.set(key, []);
    return true;
  }
  return false;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatchedBadWord(text, badwords) {
  if (!text || !badwords?.length) return null;
  const lower = text.toLowerCase();
  for (const word of badwords) {
    if (!word) continue;
    const pattern = new RegExp(`(?:^|\\W)${escapeRegex(word)}(?:$|\\W)`, 'i');
    if (pattern.test(lower) || lower.includes(word)) {
      return word;
    }
  }
  return null;
}

/**
 * Menjalankan moderasi grup otomatis: anti-link (+warn opsional), anti-toxic/badword, dan anti-spam.
 * Mengembalikan true jika pesan ditindak (dihapus) dan pemrosesan perintah harus dihentikan.
 */
export async function handleGroupModeration(sock, msg, remoteJid, senderJid, text) {
  if (!isGroupJid(remoteJid)) return false;

  const settings = await getGroupSettings(remoteJid);
  const hasLink = Boolean(settings.antilink) && /chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(text);
  const matchedBadWord = settings.antitoxic ? findMatchedBadWord(text, settings.badwords) : null;
  const spamming = settings.antispam ? isSpamming(remoteJid, senderJid) : false;

  if (!hasLink && !matchedBadWord && !spamming) {
    return false;
  }

  const { isSenderAdmin, isBotAdmin } = await getGroupStatus(sock, remoteJid, senderJid);
  if (isSenderAdmin || !isBotAdmin) return false;

  await sock.sendMessage(remoteJid, { delete: msg.key });
  const tag = `@${senderJid.split('@')[0]}`;

  if (hasLink) {
    if (settings.antilink === 'warn') {
      await issueGroupWarn(sock, remoteJid, senderJid, { reason: 'mengirim link grup lain' });
    } else {
      await sock.sendMessage(remoteJid, {
        text: `${tag} dilarang mengirim link grup lain di sini!`,
        mentions: [senderJid],
      });
    }
    return true;
  }

  if (matchedBadWord) {
    await issueGroupWarn(sock, remoteJid, senderJid, { reason: 'kata terlarang' });
    return true;
  }

  if (spamming) {
    await issueGroupWarn(sock, remoteJid, senderJid, { reason: 'spam pesan berturut-turut' });
    return true;
  }

  return false;
}

/**
 * Mengecek status AFK pengirim (kembali dari AFK) serta target yang di-tag atau di-reply.
 */
export async function handleAfkCheck(sock, msg, remoteJid, senderJid, text) {
  if (!msg.key?.fromMe && !text.toLowerCase().startsWith('.afk')) {
    const cleared = await clearAfk(senderJid);
    if (cleared) {
      const tag = `@${senderJid.split('@')[0]}`;
      await sock.sendMessage(
        remoteJid,
        {
          text: `${tag} telah kembali dari AFK (durasi: *${formatAfkDuration(cleared.since)}*).`,
          mentions: [senderJid],
        },
        { quoted: msg }
      );
    }
  }

  if (!isGroupJid(remoteJid)) return;

  const unwrapped = unwrapMessage(msg.message);
  const ctx = unwrapped?.extendedTextMessage?.contextInfo;
  const targets = new Set(ctx?.mentionedJid || []);
  if (ctx?.participant) targets.add(ctx.participant);

  const senderBase = senderJid.split(':')[0].split('@')[0];
  for (const targetJid of targets) {
    const targetBase = targetJid.split(':')[0].split('@')[0];
    if (targetBase === senderBase) continue;

    const afkData = await getAfk(targetJid);
    if (afkData) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `@${targetBase} sedang *AFK*: _${afkData.reason}_ (${formatAfkDuration(afkData.since)} lalu).`,
          mentions: [targetJid],
        },
        { quoted: msg }
      );
    }
  }
}

/**
 * Menjalankan scheduler buka/tutup grup otomatis setiap 30 detik berdasarkan jam lokal HH:MM.
 */
export function startGroupScheduler(sock) {
  return setInterval(async () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const groups = await getAllGroupSettings();

    for (const [groupJid, settings] of groups) {
      if (!isGroupJid(groupJid)) continue;

      if (settings.autoOpen === hhmm && lastScheduleRun.get(`${groupJid}:open`) !== hhmm) {
        lastScheduleRun.set(`${groupJid}:open`, hhmm);
        try {
          await sock.groupSettingUpdate(groupJid, 'not_announcement');
          await sock.sendMessage(groupJid, {
            text: `Grup dibuka otomatis sesuai jadwal pukul *${hhmm}*.`,
          });
        } catch (err) {
          console.error(`Gagal buka grup otomatis (${groupJid}):`, err.message);
        }
      }

      if (settings.autoClose === hhmm && lastScheduleRun.get(`${groupJid}:close`) !== hhmm) {
        lastScheduleRun.set(`${groupJid}:close`, hhmm);
        try {
          await sock.groupSettingUpdate(groupJid, 'announcement');
          await sock.sendMessage(groupJid, {
            text: `Grup ditutup otomatis sesuai jadwal pukul *${hhmm}*.`,
          });
        } catch (err) {
          console.error(`Gagal tutup grup otomatis (${groupJid}):`, err.message);
        }
      }
    }
  }, 30_000);
}
