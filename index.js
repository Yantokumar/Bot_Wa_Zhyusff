import { promises as fs } from 'node:fs';
import path from 'node:path';
import makeWASocket, {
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
let botIconCache = null;
let isReconnecting = false;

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

async function startBot() {
  if (isReconnecting) return;
  isReconnecting = true;

  console.log('Menghubungkan ke WhatsApp...');
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const version = await getWaVersion();

  const sock = makeWASocket({
    version,
    logger,
    auth: state,
  });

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
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const errMsg = lastDisconnect?.error?.message || 'Tidak diketahui';
      const isLoggedOut = statusCode === DisconnectReason.loggedOut;
      const isReplaced = statusCode === DisconnectReason.connectionReplaced;
      const shouldReconnect = !isLoggedOut && !isReplaced;

      console.log(`Koneksi terputus (kode: ${statusCode ?? '-'}, alasan: ${errMsg}).`);
      if (isLoggedOut) {
        console.log('Sesi keluar (logged out). Hapus folder auth_info lalu jalankan ulang npm start.');
      } else if (isReplaced) {
        console.log('Sesi digantikan oleh koneksi lain. Hentikan instance bot lain lalu jalankan ulang.');
      } else if (shouldReconnect) {
        console.log('Menyambung ulang dalam 3 detik...');
        isReconnecting = false;
        setTimeout(() => {
          startBot().catch((err) => console.error('Gagal menyambung ulang:', err));
        }, 3000);
        return;
      }
      isReconnecting = false;
    } else if (connection === 'open') {
      clearTimers();
      schedulerTimer = startGroupScheduler(sock);
      reminderTimer = startReminderScheduler(sock);
      await connectChannel(sock);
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
        sock.readMessages([msg.key]).catch(() => {});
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
}

startBot().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
