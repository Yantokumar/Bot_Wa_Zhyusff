import { formatUptime } from '../../utils/message.js';

export async function handlePing({ sock, remoteJid, msg }) {
  const msgTs = Number(msg.messageTimestamp || 0) * 1000;
  const latency = msgTs > 0 ? Math.max(0, Date.now() - msgTs) : 0;

  await sock.sendMessage(
    remoteJid,
    { text: `Pong! Respon: ${latency} ms | Aktif: ${formatUptime(process.uptime())}` },
    { quoted: msg }
  );
}
