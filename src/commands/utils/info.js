import { BOT_NAME, isOwner, normalizePhoneNumber } from '../../config.js';
import { getPrefix } from '../../utils/botStore.js';
import { formatUptime } from '../../utils/message.js';

export async function handleInfo({ sock, remoteJid, msg, senderJid }) {
  const name = msg.pushName || 'Pengguna';
  const phone = normalizePhoneNumber(msg?.key?.participantAlt || msg?.key?.remoteJidAlt || senderJid);
  const jid = phone ? `${phone}@s.whatsapp.net` : senderJid;
  const lid = senderJid?.endsWith('@lid') ? senderJid : '-';
  const ownerFlag = isOwner(senderJid, msg);

  let bio = '-';
  try {
    const statusRes = await sock.fetchStatus(jid);
    const fetched = Array.isArray(statusRes) ? statusRes[0]?.status : statusRes?.status;
    if (fetched) bio = String(fetched);
  } catch {
    // Abaikan jika privasi status disembunyikan
  }

  const prefix = await getPrefix();
  const divider = '────────────────────────';

  const infoText = [
    '📋 *DETAIL PROFIL WHATSAPP*',
    '',
    '👤 *DATA DIRI SENDIRI*',
    divider,
    `📛 *Nama*    : ${name}`,
    `📱 *Nomor*   : ${phone ? `+${phone}` : '-'}`,
    `🔑 *LID*     : ${lid}`,
    `🆔 *JID*     : ${jid}`,
    `💬 *Info Bio*: ${bio}`,
    `👑 *Role*    : ${ownerFlag ? 'Owner Bot ✅' : 'Member 👤'}`,
    divider,
    '',
    `🤖 *INFO ${BOT_NAME.toUpperCase()}*`,
    `• *Prefix*   : ${prefix}`,
    `• *Node.js*  : ${process.version}`,
    `• *Aktif*    : ${formatUptime(process.uptime())}`,
    divider,
    `> _Ketik ${prefix}menu untuk melihat seluruh fitur bot._`,
  ].join('\n');

  await sock.sendMessage(remoteJid, { text: infoText }, { quoted: msg });
}
