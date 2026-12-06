import {
  addReminder,
  getUserReminders,
  removeUserReminder,
} from '../../utils/reminderStore.js';

const MAX_DELAY_MS = 7 * 24 * 60 * 60 * 1000; // Maksimal 7 hari

export function parseDurationMs(raw) {
  const match = String(raw || '').trim().toLowerCase().match(/^(\d+)(s|d|dtk|detik|m|mnt|menit|j|jam|h|hari)$/);
  if (!match) return null;

  const value = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(value) || value <= 0) return null;

  let multiplier = 0;
  if (unit === 's' || unit === 'd' || unit === 'dtk' || unit === 'detik') {
    multiplier = 1000;
  } else if (unit === 'm' || unit === 'mnt' || unit === 'menit') {
    multiplier = 60 * 1000;
  } else if (unit === 'j' || unit === 'jam' || unit === 'h') {
    multiplier = 60 * 60 * 1000;
  } else if (unit === 'hari') {
    multiplier = 24 * 60 * 60 * 1000;
  }

  const ms = value * multiplier;
  if (ms < 5000 || ms > MAX_DELAY_MS) return null;
  return ms;
}

function formatRemaining(ms) {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const parts = [];
  if (hrs > 0) parts.push(`${hrs} jam`);
  if (mins > 0) parts.push(`${mins} menit`);
  if (secs > 0 && hrs === 0) parts.push(`${secs} detik`);
  return parts.join(' ');
}

export async function handleReminder({ sock, remoteJid, msg, args, senderJid }) {
  const tokens = args ? args.split(/\s+/) : [];
  const first = (tokens[0] || '').toLowerCase();

  if (first === 'list') {
    const items = await getUserReminders(senderJid, remoteJid);
    if (items.length === 0) {
      await sock.sendMessage(
        remoteJid,
        { text: '⏰ *BELUM ADA PENGINGAT*\nKamu belum memiliki pengingat aktif di chat ini.\n_Buat baru dengan: *.reminder 10m pesan pengingat*_' },
        { quoted: msg }
      );
      return;
    }
    const lines = items.map((item, i) => {
      const rem = formatRemaining(item.triggerAt - Date.now());
      return `${i + 1}. *${item.text}* (dalam ${rem})`;
    });
    await sock.sendMessage(
      remoteJid,
      { text: `*Daftar Pengingat Aktif:*\n${lines.join('\n')}\n\n_Ketik *.reminder del <nomor>* untuk membatalkan._` },
      { quoted: msg }
    );
    return;
  }

  if (first === 'del' || first === 'hapus') {
    const index = Number(tokens[1]);
    if (!Number.isInteger(index) || index < 1) {
      await sock.sendMessage(
        remoteJid,
        { text: '🗑️ *HAPUS PENGINGAT*\nFormat: *.reminder del <nomor>*\n_Lihat nomor pengingatmu dengan mengetik *.reminder list*._' },
        { quoted: msg }
      );
      return;
    }
    const removed = await removeUserReminder(senderJid, remoteJid, index);
    await sock.sendMessage(
      remoteJid,
      { text: removed ? `Pengingat *"${removed.text}"* dibatalkan.` : 'Nomor pengingat tidak ditemukan.' },
      { quoted: msg }
    );
    return;
  }

  const delayMs = parseDurationMs(first);
  const messageText = tokens.slice(1).join(' ').trim();

  if (!delayMs || !messageText) {
    await sock.sendMessage(
      remoteJid,
      {
        text: [
          'Format: *.reminder <waktu> <pesan>*',
          'Satuan waktu: *s/d* (detik), *m* (menit), *j/h* (jam), *hari* (min. 5 detik, maks. 7 hari).',
          'Contoh: *.reminder 30m rapat dimulai*',
          'Lihat daftar: *.reminder list* | Hapus: *.reminder del 1*',
        ].join('\n'),
      },
      { quoted: msg }
    );
    return;
  }

  await addReminder({ remoteJid, senderJid, text: messageText, delayMs });
  await sock.sendMessage(
    remoteJid,
    { text: `⏰ Sip! Saya akan mengingatkan kamu dalam *${formatRemaining(delayMs)}*: _"${messageText}"_` },
    { quoted: msg }
  );
}
