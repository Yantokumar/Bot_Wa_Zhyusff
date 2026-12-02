import { BOT_NAME } from '../../config.js';
import { formatUptime } from '../../utils/message.js';

export async function handlePing({ sock, remoteJid, msg }) {
  const msgTs = Number(msg.messageTimestamp || 0) * 1000;
  const latency = msgTs > 0 ? Math.max(0, Date.now() - msgTs) : 0;
  const divider = '────────────────────────';

  const text = [
    `⚡ *STATUS KECEPATAN ${BOT_NAME.toUpperCase()}*`,
    divider,
    `🚀 *Respon* : ${latency} ms`,
    `⏱️ *Aktif*  : ${formatUptime(process.uptime())}`,
    `🟢 *Status* : Online & Stabil`,
    divider,
  ].join('\n');

  await sock.sendMessage(remoteJid, { text }, { quoted: msg });
}
