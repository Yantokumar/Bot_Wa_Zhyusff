import { addWarn, resetWarn } from './groupStore.js';

export const MAX_WARNINGS = 3;

/**
 * Memberikan +1 peringatan kepada anggota grup dan otomatis mengeluarkan jika mencapai batas.
 */
export async function issueGroupWarn(sock, remoteJid, targetJid, { reason = '', quotedMsg = null } = {}) {
  const count = await addWarn(remoteJid, targetJid);
  const tag = `@${targetJid.split('@')[0]}`;
  const reasonSuffix = reason ? ` (${reason})` : '';
  const options = quotedMsg ? { quoted: quotedMsg } : {};

  if (count >= MAX_WARNINGS) {
    await resetWarn(remoteJid, targetJid);
    await sock.sendMessage(
      remoteJid,
      {
        text: `${tag} sudah mencapai *${MAX_WARNINGS}/${MAX_WARNINGS}* peringatan${reasonSuffix} dan akan dikeluarkan dari grup.`,
        mentions: [targetJid],
      },
      options
    );
    try {
      await sock.groupParticipantsUpdate(remoteJid, [targetJid], 'remove');
    } catch (err) {
      console.error('Gagal mengeluarkan anggota (warn):', err);
    }
    return { count, kicked: true };
  }

  await sock.sendMessage(
    remoteJid,
    {
      text: `Peringatan untuk ${tag} (*${count}/${MAX_WARNINGS}*)${reasonSuffix}. Jika mencapai ${MAX_WARNINGS}×, otomatis dikeluarkan dari grup.`,
      mentions: [targetJid],
    },
    options
  );
  return { count, kicked: false };
}
