import { promises as fs } from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve('data');
const REMINDERS_FILE = path.join(DATA_DIR, 'reminders.json');

let cache = null;
let writeQueue = Promise.resolve();

async function loadAll() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(REMINDERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = Array.isArray(parsed) ? parsed : [];
  } catch {
    cache = [];
  }
  return cache;
}

function saveAll(list) {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(REMINDERS_FILE, JSON.stringify(list, null, 2), 'utf8');
  });
  return writeQueue;
}

export async function addReminder({ remoteJid, senderJid, text, delayMs }) {
  const list = await loadAll();
  const item = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    remoteJid,
    senderJid,
    text,
    triggerAt: Date.now() + delayMs,
    createdAt: Date.now(),
  };
  list.push(item);
  await saveAll(list);
  return item;
}

export async function getUserReminders(senderJid, remoteJid) {
  const list = await loadAll();
  const base = senderJid.split(':')[0].split('@')[0];
  return list.filter(
    (r) => r.remoteJid === remoteJid && r.senderJid.split(':')[0].split('@')[0] === base
  );
}

export async function removeUserReminder(senderJid, remoteJid, indexOneBased) {
  const list = await loadAll();
  const base = senderJid.split(':')[0].split('@')[0];
  const userItems = list.filter(
    (r) => r.remoteJid === remoteJid && r.senderJid.split(':')[0].split('@')[0] === base
  );
  const target = userItems[indexOneBased - 1];
  if (!target) return null;

  const idx = list.findIndex((r) => r.id === target.id);
  if (idx !== -1) {
    list.splice(idx, 1);
    await saveAll(list);
  }
  return target;
}

/**
 * Mengecek pengingat yang jatuh tempo setiap 5 detik dan men-tag pemilik pengingat.
 */
export function startReminderScheduler(sock) {
  return setInterval(async () => {
    try {
      const list = await loadAll();
      if (list.length === 0) return;

      const now = Date.now();
      const due = list.filter((r) => r.triggerAt <= now);
      if (due.length === 0) return;

      const remaining = list.filter((r) => r.triggerAt > now);
      cache = remaining;
      await saveAll(remaining);

      for (const item of due) {
        const num = item.senderJid.split(':')[0].split('@')[0];
        try {
          await sock.sendMessage(item.remoteJid, {
            text: `⏰ *PENGINGAT!*\n\n@${num} ${item.text}`,
            mentions: [item.senderJid],
          });
        } catch (err) {
          console.error('Gagal mengirim reminder:', err);
        }
      }
    } catch (err) {
      console.error('Error pada reminder scheduler:', err);
    }
  }, 5000);
}
