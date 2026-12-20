import { promises as fs } from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { dispatchCommand, hasCommand } from './src/commands/index.js';
import { handleGameAnswer } from './src/commands/games/tebakkata.js';
import { handleMenfessDirectReply } from './src/commands/utils/menfess.js';
import { BOT_NAME, CHANNEL_NAME, CHANNEL_URL, isOwner, normalizePhoneNumber } from './src/config.js';
import {
  createServerBackup,
  isAuthHealthy,
  logSessionEvent,
  restoreServerBackup,
  startBackupScheduler,
} from './src/utils/backupSystem.js';
import {
  getAntiCall,
  getAutoRead,
  getBotMode,
  getChannelInfo,
  getMaintenance,
  getPrefix,
  isUserBanned,
  setChannelInfo,
} from './src/utils/botStore.js';
import {
  handleAfkCheck,
  handleGroupModeration,
  startGroupScheduler,
} from './src/utils/groupModeration.js';
import { getGroupSettings } from './src/utils/groupStore.js';
import { getCommandText } from './src/utils/message.js';
import { startReminderScheduler } from './src/utils/reminderStore.js';
import { installSoundStickerHook } from './src/utils/soundSticker.js';

try {
  process.loadEnvFile();
} catch {
  // File .env opsional (diperlukan jika mengaktifkan .ai dengan GEMINI_API_KEY)
}

const logger = pino({ level: 'silent' });
installSoundStickerHook();

async function getWaVersion() {
  try {
    const live = await fetchLatestWaWebVersion();
    if (live?.isLatest && Array.isArray(live.version)) {
      return live.version;
    }
  } catch {
    // Fallback ke fetchLatestBaileysVersion jika gagal mengambil versi live
  }
  const { version } = await fetchLatestBaileysVersion();
  return version;
}

async function formatParticipantTemplate(sock, groupJid, participantJid, template, fallback) {
  const num = participantJid.split('@')[0];
  let groupName = 'grup ini';
  if (template && template.includes('@group')) {
    try {
      const meta = await sock.groupMetadata(groupJid);
      groupName = meta.subject || groupName;
    } catch {
      // Abaikan jika gagal membaca metadata grup
    }
  }
  const base = template || fallback;
  return base.replace(/@user/gi, `@${num}`).replace(/@group/gi, groupName);
}

let schedulerTimer = null;
let reminderTimer = null;
let backupTimer = null;
let botIconCache = null;
let isReconnecting = false;
let reconnectAttempt = 0;
let lastAutoRestoreAt = 0;
let lastOpenBackupAt = 0;

async function getBotIconBuffer() {
  if (botIconCache) return botIconCache;
  try {
    botIconCache = await fs.readFile(path.resolve('assets', 'icon.jpg'));
    return botIconCache;
  } catch {
    return null;
  }
}

function applyForwardedContext(sock) {
  const rawSendMessage = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, options) => {
    if (
      content &&
      typeof content === 'object' &&
      !content.react &&
      !content.delete &&
      !content.pin &&
      (content.text || content.image || content.video || content.audio || content.document || content.sticker)
    ) {
      const channel = await getChannelInfo();
      const forwardedContext = {
        forwardingScore: 999,
        isForwarded: true,
        ...(channel.jid
          ? {
            forwardedNewsletterMessageInfo: {
              newsletterJid: channel.jid,
              newsletterName: channel.name || 'Ikuti Saluran Info Bot',
              serverMessageId: 100,
            },
          }
          : {}),
      };
      content = {
        ...content,
        contextInfo: {
          ...forwardedContext,
          ...(content.contextInfo || {}),
        },
      };
    }
    return rawSendMessage(jid, content, options);
  };
}

function clearTimers() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  if (reminderTimer) {
    clearInterval(reminderTimer);
    reminderTimer = null;
  }
  if (backupTimer) {
    clearInterval(backupTimer);
    backupTimer = null;
  }
}

async function connectChannel(sock) {
  try {
    const currentChannel = await getChannelInfo();
    const inviteMatch = CHANNEL_URL.match(/whatsapp\.com\/channel\/([A-Za-z0-9]+)/i);
    if (!currentChannel.jid && inviteMatch) {
      const meta = await sock.newsletterMetadata('invite', inviteMatch[1]);
      if (meta?.id) {
        await setChannelInfo(meta.id, meta.name || CHANNEL_NAME);
        console.log(`Saluran WhatsApp terhubung: ${meta.name || CHANNEL_NAME} (${meta.id})`);
      }
    }
  } catch (err) {
    console.error('Gagal resolve link saluran:', err?.message || err);
  }
}

function scheduleReconnect() {
  const delayMs = Math.min(30_000, Math.round(3000 * (1.5 ** reconnectAttempt)));
  reconnectAttempt += 1;
  console.log(`Menyambung ulang dalam ${Math.round(delayMs / 1000)} detik (percobaan #${reconnectAttempt})...`);
  setTimeout(() => {
    startBot().catch((err) => console.error('Gagal menyambung ulang:', err));
  }, delayMs);
}

async function tryAutoRestoreAuth(reasonTag) {
  const now = Date.now();
  if (now - lastAutoRestoreAt < 60 * 60_000) return false;
  lastAutoRestoreAt = now;
  try {
    const res = await restoreServerBackup({ scope: 'auth' });
    await logSessionEvent(`Auto-restore auth (${reasonTag}) dari ${res.name}`);
    console.log(`♻️ Auto-restore sesi dari ${res.name} berhasil.`);
    return true;
  } catch (err) {
    await logSessionEvent(`Auto-restore gagal (${reasonTag}): ${err?.message || err}`);
    return false;
  }
}

let activeSock = null;

async function startBot() {
  if (isReconnecting) return;
  isReconnecting = true;

  try {
    console.log('Menghubungkan ke WhatsApp...');
    const credsExists = await fs.access('auth_info/creds.json').then(() => true, () => false);
    if (credsExists && !(await isAuthHealthy('auth_info'))) {
      await tryAutoRestoreAuth('creds-corrupt');
    }

    const { state, saveCreds } = await useMultiFileAuthState('auth_info');
    const version = await getWaVersion();

    const sock = makeWASocket({
      version,
      logger,
      auth: state,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      keepAliveIntervalMs: 30_000,
      connectTimeoutMs: 60_000,
      defaultQueryTimeoutMs: 60_000,
      shouldIgnoreJid: (jid) => jid === 'status@broadcast',
    });
    activeSock = sock;

    applyForwardedContext(sock);

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log('\nScan QR Code berikut di WhatsApp (Perangkat Tertaut):\n');
        qrcode.generate(qr, { small: true });
      }

      if (connection === 'close') {
        clearTimers();
        try {
          sock.ev.removeAllListeners();
        } catch {
          // Abaikan error saat membersihkan listener
        }
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const errMsg = lastDisconnect?.error?.message || 'Tidak diketahui';
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isReplaced = statusCode === DisconnectReason.connectionReplaced;
        const isBadSession = statusCode === DisconnectReason.badSession;

        console.log(`Koneksi terputus (kode: ${statusCode ?? '-'}, alasan: ${errMsg}).`);
        await logSessionEvent(`DISCONNECT kode=${statusCode ?? '-'} alasan="${errMsg}"`);

        if (isReplaced) {
          console.log('Sesi digantikan oleh koneksi lain (440). Pastikan tidak ada 2 bot berjalan bersamaan.');
          isReconnecting = false;
          setInterval(() => {}, 60_000);
          return;
        }

        if (isBadSession) {
          const restored = await tryAutoRestoreAuth('badSession-500');
          isReconnecting = false;
          if (restored) {
            scheduleReconnect();
            return;
          }
        }

        if (isLoggedOut) {
          const healthy = await isAuthHealthy('auth_info');
          if (!healthy && (await tryAutoRestoreAuth('loggedOut-401-corrupt'))) {
            isReconnecting = false;
            scheduleReconnect();
            return;
          }
          console.log('Sesi keluar (401 loggedOut). Hapus folder auth_info lalu restart PM2 untuk scan QR baru.');
          isReconnecting = false;
          setInterval(() => {}, 60_000);
          return;
        }

        isReconnecting = false;
        scheduleReconnect();
        return;
      } else if (connection === 'open') {
        clearTimers();
        reconnectAttempt = 0;
        schedulerTimer = startGroupScheduler(sock);
        reminderTimer = startReminderScheduler(sock);
        backupTimer = startBackupScheduler();
        await connectChannel(sock);
        await logSessionEvent('OPEN koneksi WhatsApp tersambung.');
        if (Date.now() - lastOpenBackupAt > 30 * 60_000) {
          lastOpenBackupAt = Date.now();
          createServerBackup({ reason: 'session-open' }).catch((err) => {
            console.error('Gagal membuat backup awal sesi:', err?.message || err);
          });
        }
        console.log(`${BOT_NAME} siap digunakan! Ketik .menu di WhatsApp untuk melihat daftar perintah.`);
        isReconnecting = false;
      }
    });

  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    if (action !== 'add' && action !== 'remove') return;
    try {
      const settings = await getGroupSettings(id);
      const isJoin = action === 'add';
      if (isJoin && !settings.welcome) return;
      if (!isJoin && !settings.goodbye) return;

      const template = isJoin ? settings.welcomeText : settings.goodbyeText;
      const fallback = isJoin
        ? 'Selamat datang @user di grup! Ketik *.menu* untuk melihat fitur bot.'
        : 'Selamat tinggal @user, sampai jumpa lagi!';

      for (const participant of participants) {
        const text = await formatParticipantTemplate(sock, id, participant, template, fallback);
        await sock.sendMessage(id, {
          text,
          mentions: [participant],
        });
      }
    } catch (err) {
      console.error('Gagal mengirim pesan welcome/goodbye:', err);
    }
  });

  sock.ev.on('call', async (calls) => {
    try {
      if (!(await getAntiCall())) return;
      for (const call of calls) {
        if (call.status !== 'offer' || isOwner(call.from)) continue;
        await sock.rejectCall(call.id, call.from);
        await sock.sendMessage(call.from, {
          text: '⚠️ Maaf, nomor bot tidak menerima panggilan suara atau video.',
        });
      }
    } catch (err) {
      console.error('Gagal menolak panggilan (anticall):', err);
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message) continue;

      const remoteJid = msg.key.remoteJid;
      if (!remoteJid || remoteJid === 'status@broadcast') continue;

      if (!msg.key.fromMe && (await getAutoRead())) {
        sock.readMessages([msg.key]).catch(() => { });
      }

      const senderJid = msg.key.participant || msg.key.remoteJid;
      const text = getCommandText(msg);

      if (await handleGroupModeration(sock, msg, remoteJid, senderJid, text)) {
        continue;
      }

      await handleAfkCheck(sock, msg, remoteJid, senderJid, text);

      const owner = isOwner(senderJid, msg);
      if (!owner && (await isUserBanned(senderJid, msg))) continue;

      if (await handleMenfessDirectReply({ sock, remoteJid, msg, text, senderJid })) {
        continue;
      }

      if (await handleGameAnswer({ sock, remoteJid, msg, text, senderJid })) {
        continue;
      }

      const prefix = await getPrefix();
      if (!text.startsWith(prefix)) continue;

      if (!owner && (await getBotMode()) === 'self') continue;

      const [rawCmd, ...rest] = text.split(/\s+/);
      const cmd = `.${rawCmd.slice(prefix.length).toLowerCase()}`;
      const args = rest.join(' ').trim();

      if (!owner && hasCommand(cmd)) {
        const maintenance = await getMaintenance();
        if (maintenance.enabled) {
          const caption = [
            `🛠️ *${BOT_NAME.toUpperCase()} SEDANG MAINTENANCE*`,
            '',
            'Mohon maaf, semua fitur bot sementara dialihkan karena sedang dalam pemeliharaan.',
            `⏳ *Perkiraan waktu:* ${maintenance.eta || 'Segera kembali'}`,
            '',
            '_Terima kasih atas pengertiannya._',
          ].join('\n');
          const iconBuffer = await getBotIconBuffer();
          await sock.sendMessage(
            remoteJid,
            iconBuffer ? { image: iconBuffer, caption } : { text: caption },
            { quoted: msg }
          );
          continue;
        }
      }

      await dispatchCommand(cmd, {
        sock,
        remoteJid,
        msg,
        logger,
        cmd,
        args,
        senderJid,
      });
    }
  });
  } catch (err) {
    isReconnecting = false;
    console.error('Gagal inisialisasi koneksi WhatsApp:', err?.message || err);
    await logSessionEvent(`INIT_ERROR ${err?.message || err}`);
    scheduleReconnect();
  }
}

async function shutdown(signal) {
  clearTimers();
  try {
    await logSessionEvent(`SHUTDOWN sinyal=${signal}`);
    activeSock?.ws?.close?.();
  } catch {
    // Abaikan error saat menutup socket
  }
  setTimeout(() => process.exit(0), 500);
}

process.once('SIGINT', () => { shutdown('SIGINT'); });
process.once('SIGTERM', () => { shutdown('SIGTERM'); });

startBot().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
