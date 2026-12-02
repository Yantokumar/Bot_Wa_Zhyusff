import { extractTargetUsers, getGroupStatus, isGroupJid } from '../../utils/groupAuth.js';
import { issueGroupWarn } from '../../utils/groupWarn.js';

const ACTION_MAP = {
  '.kick': { action: 'remove', label: 'dikeluarkan dari grup' },
  '.promote': { action: 'promote', label: 'dijadikan admin grup' },
  '.demote': { action: 'demote', label: 'dicabut dari status admin' },
};

export async function handleGroupAdmin({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (!isGroupJid(remoteJid)) {
    await sock.sendMessage(remoteJid, { text: 'Perintah ini hanya bisa digunakan di dalam grup.' }, { quoted: msg });
    return;
  }

  const status = await getGroupStatus(sock, remoteJid, senderJid);
  if (!status.isSenderAdmin) {
    await sock.sendMessage(remoteJid, { text: 'Perintah ini khusus admin grup.' }, { quoted: msg });
    return;
  }
  if (!status.isBotAdmin) {
    await sock.sendMessage(remoteJid, { text: 'Jadikan bot sebagai admin grup terlebih dahulu.' }, { quoted: msg });
    return;
  }

  const targets = extractTargetUsers(msg, args);
  if (targets.length === 0) {
    const usage = cmd === '.add'
      ? 'Contoh: *.add 6281234567890* (atau 081234567890)'
      : `Tag (@user) atau balas pesan anggota dengan perintah *${cmd}*`;
    await sock.sendMessage(remoteJid, { text: usage }, { quoted: msg });
    return;
  }

  if (cmd === '.add') {
    try {
      await sock.groupParticipantsUpdate(remoteJid, targets, 'add');
      const mentionsText = targets.map((j) => `@${j.split('@')[0]}`).join(', ');
      await sock.sendMessage(
        remoteJid,
        { text: `Berhasil menambahkan ${mentionsText} ke grup.`, mentions: targets },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Gagal menambah anggota:', err);
      await sock.sendMessage(
        remoteJid,
        { text: 'Gagal menambahkan nomor tersebut. Pastikan nomor terdaftar di WhatsApp dan tidak membatasi undangan grup.' },
        { quoted: msg }
      );
    }
    return;
  }

  // Filter agar bot tidak menindak dirinya sendiri
  const validTargets = targets.filter((j) => !status.botJid || j.split('@')[0] !== status.botJid.split('@')[0]);
  if (validTargets.length === 0) {
    await sock.sendMessage(remoteJid, { text: 'Tidak bisa menjalankan perintah ini ke bot sendiri.' }, { quoted: msg });
    return;
  }

  if (cmd === '.warn') {
    for (const target of validTargets) {
      await issueGroupWarn(sock, remoteJid, target, { quotedMsg: msg });
    }
    return;
  }

  const spec = ACTION_MAP[cmd];
  if (!spec) return;

  try {
    await sock.groupParticipantsUpdate(remoteJid, validTargets, spec.action);
    const mentionsText = validTargets.map((j) => `@${j.split('@')[0]}`).join(', ');
    await sock.sendMessage(
      remoteJid,
      { text: `${mentionsText} berhasil ${spec.label}.`, mentions: validTargets },
      { quoted: msg }
    );
  } catch (err) {
    console.error(`Gagal menjalankan ${cmd}:`, err);
    await sock.sendMessage(remoteJid, { text: `Gagal menjalankan perintah *${cmd}*.` }, { quoted: msg });
  }
}
