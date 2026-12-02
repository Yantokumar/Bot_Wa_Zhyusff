import { formatAfkDuration, getAllAfk, setAfk } from '../../utils/afkStore.js';

export async function handleAfk({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (cmd === '.listafk') {
    const list = await getAllAfk();
    if (list.length === 0) {
      await sock.sendMessage(remoteJid, { text: 'Tidak ada pengguna yang sedang AFK saat ini.' }, { quoted: msg });
      return;
    }

    const mentions = [];
    const lines = list.map((item, idx) => {
      const base = item.jid.split(':')[0].split('@')[0];
      mentions.push(item.jid);
      return `${idx + 1}. @${base} — _${item.reason}_ (${formatAfkDuration(item.since)} lalu)`;
    });

    await sock.sendMessage(
      remoteJid,
      { text: `*Daftar Pengguna AFK (${list.length}):*\n${lines.join('\n')}`, mentions },
      { quoted: msg }
    );
    return;
  }

  const reason = args.trim() || 'Tanpa alasan';
  await setAfk(senderJid, reason);
  const tag = `@${senderJid.split('@')[0]}`;
  await sock.sendMessage(
    remoteJid,
    {
      text: `${tag} sekarang sedang *AFK*.\nAlasan: _${reason}_`,
      mentions: [senderJid],
    },
    { quoted: msg }
  );
}
