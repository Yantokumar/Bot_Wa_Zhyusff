import { stdin, stdout } from 'node:process';
import readline from 'node:readline/promises';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { dispatchCommand } from './src/commands/index.js';
import { handleMenfessDirectReply } from './src/commands/utils/menfess.js';
import { BOT_NAME, isOwner, normalizePhoneNumber } from './src/config.js';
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
let authChoice = null;

async function promptAuthMethod() {
  if (authChoice) return authChoice;
  const rl = readline.createInterface({ input: stdin, output: stdout });
  try {
    console.log('\n=== PILIH METODE LOGIN WHATSAPP ===');
    console.log('1. QR Code (Scan di Perangkat Tertaut)');
    console.log('2. Pairing Code (Masukkan Nomor WhatsApp)');
    const choice = (await rl.question('Pilih metode (1/2) [default: 1]: ')).trim();

    if (choice === '2') {
      let phoneNumber = '';
      while (phoneNumber.length < 10) {
        const raw = await rl.question('Masukkan nomor WhatsApp bot (contoh: 6281234567890 atau 08123456789): ');
        phoneNumber = normalizePhoneNumber(raw);
        if (phoneNumber.length < 10) {
          console.log('Nomor tidak valid. Masukkan minimal 10 digit angka.');
        }
      }
      authChoice = { method: 'pairing', phoneNumber };
    } else {
      authChoice = { method: 'qr', phoneNumber: '' };
    }
    return authChoice;
  } finally {
    rl.close();
  }
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  const needsAuth = !state.creds.registered;
  const selectedAuth = needsAuth ? await promptAuthMethod() : { method: 'qr', phoneNumber: '' };

  console.log('Menghubungkan ke WhatsApp...');
  const version = await getWaVersion();

  const sock = makeWASocket({
    version,
    logger,
    auth: state,
    ...(selectedAuth.method === 'pairing' ? { browser: Browsers.ubuntu('Chrome') } : {}),
  });

  let pairingRequested = false;

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      if (needsAuth && selectedAuth.method === 'pairing') {
        if (!pairingRequested) {
          pairingRequested = true;
          try {
            const code = await sock.requestPairingCode(selectedAuth.phoneNumber);
            const formatted = code?.match(/.{1,4}/g)?.join('-') || code;
            console.log(`\nKode Pairing WhatsApp Anda: ${formatted}`);
            console.log('Buka WhatsApp > Perangkat Tertaut > Tautkan Perangkat > Tautkan dengan nomor telepon.\n');
          } catch (err) {
            console.error('Gagal meminta pairing code:', err?.message || err);
          }
        }
      } else {
        console.log('\nScan QR Code berikut di WhatsApp (Perangkat Tertaut):\n');
        qrcode.generate(qr, { small: true });
      }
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
      authChoice = null;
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
