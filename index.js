import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { dispatchCommand } from './src/commands/index.js';
import { handleMenfessDirectReply } from './src/commands/utils/menfess.js';
import { BOT_NAME, isOwner } from './src/config.js';
import { getBotMode, isUserBanned } from './src/utils/botStore.js';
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

async function startBot() {
  console.log('Menghubungkan ke WhatsApp...');
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const version = await getWaVersion();

  const sock = makeWASocket({
    version,
    logger,
    auth: state,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      console.log('\nScan QR Code berikut di WhatsApp (Perangkat Tertaut):\n');
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'close') {
      if (schedulerTimer) {
        clearInterval(schedulerTimer);
        schedulerTimer = null;
      }
      if (reminderTimer) {
        clearInterval(reminderTimer);
        reminderTimer = null;
      }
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
        setTimeout(() => {
          startBot().catch((err) => console.error('Gagal menyambung ulang:', err));
        }, 3000);
      }
    } else if (connection === 'open') {
      if (schedulerTimer) clearInterval(schedulerTimer);
      if (reminderTimer) clearInterval(reminderTimer);
      schedulerTimer = startGroupScheduler(sock);
      reminderTimer = startReminderScheduler(sock);
      console.log(`${BOT_NAME} siap digunakan! Ketik .menu di WhatsApp untuk melihat daftar perintah.`);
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

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message) continue;

      const remoteJid = msg.key.remoteJid;
      if (!remoteJid || remoteJid === 'status@broadcast') continue;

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

      if (!text.startsWith('.')) continue;

      if (!owner && (await getBotMode()) === 'self') continue;

      const [rawCmd, ...rest] = text.split(/\s+/);
      const cmd = rawCmd.toLowerCase();
      const args = rest.join(' ').trim();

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
