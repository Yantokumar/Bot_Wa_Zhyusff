import { unwrapMessage } from './message.js';

export function isGroupJid(jid) {
  return Boolean(jid && jid.endsWith('@g.us'));
}

export async function getGroupStatus(sock, groupJid, senderJid) {
  const meta = await sock.groupMetadata(groupJid);
  const participants = meta.participants || [];
  const botBase = sock.user?.id?.split(':')[0]?.split('@')[0] || '';
  const botLidBase = sock.user?.lid?.split(':')[0]?.split('@')[0] || '';
  const botIds = [botBase, botLidBase].filter(Boolean);

  const isAdmin = (jid) => {
    if (!jid) return false;
    const base = jid.split(':')[0].split('@')[0];
    const p = participants.find((item) => {
      const ids = [item.id, item.lid, item.phoneNumber]
        .filter(Boolean)
        .map((v) => v.split(':')[0].split('@')[0]);
      return ids.includes(base);
    });
    return Boolean(p && (p.admin === 'admin' || p.admin === 'superadmin'));
  };

  return {
    meta,
    participants,
    botJid: botBase ? `${botBase}@s.whatsapp.net` : null,
    botIds,
    isSenderAdmin: isAdmin(senderJid),
    isBotAdmin: botIds.some((id) => isAdmin(id)),
  };
}

/**
 * Mengambil target JID dari mention (@user), reply pesan, atau nomor telepon di argumen.
 */
export function extractTargetUsers(msg, args = '') {
  const m = unwrapMessage(msg.message);
  const ctx = m?.extendedTextMessage?.contextInfo;

  if (ctx?.mentionedJid?.length) {
    return [...new Set(ctx.mentionedJid)];
  }
  if (ctx?.participant) {
    return [ctx.participant];
  }

  const digits = args.replace(/\D/g, '');
  if (digits.length >= 8) {
    const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
    return [`${normalized}@s.whatsapp.net`];
  }

  return [];
}
