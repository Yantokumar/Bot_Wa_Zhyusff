import { BOT_NAME, OWNER_IG } from '../../config.js';
import { formatUptime } from '../../utils/message.js';

export async function handleInfo({ sock, remoteJid, msg }) {
  const infoText = [
    `*${BOT_NAME}*`,
    `IG: ${OWNER_IG}`,
    `Node.js: ${process.version}`,
    `Uptime: ${formatUptime(process.uptime())}`,
  ].join('\n');

  await sock.sendMessage(remoteJid, { text: infoText }, { quoted: msg });
}
