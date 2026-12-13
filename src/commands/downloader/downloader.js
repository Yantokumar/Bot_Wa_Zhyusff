import { downloadMedia } from '../../services/downloader.js';
import { reactMessage } from '../../utils/message.js';

export async function handleDownloader({ sock, remoteJid, msg, cmd, args }) {
  const isPlay = cmd === '.play';
  const audioOnly = cmd === '.ytmp3' || isPlay;

  let targetQuery = '';
  if (isPlay) {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Masukkan judul lagu atau link YouTube.\nContoh: *.play Dewa 19 Separuh Nafas*' },
        { quoted: msg }
      );
      return;
    }
    targetQuery = /^https?:\/\//i.test(args) ? args.split(/\s+/)[0] : `ytsearch1:${args}`;
  } else {
    const url = args.split(/\s+/)[0];
    if (!url || !/^https?:\/\//i.test(url)) {
      await sock.sendMessage(
        remoteJid,
        { text: `Masukkan link yang valid. Contoh: *${cmd} https://...*` },
        { quoted: msg }
      );
      return;
    }
    targetQuery = url;
  }

  await reactMessage(sock, remoteJid, msg, '⏳');

  try {
    const { items } = await downloadMedia(targetQuery, { audioOnly });
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const quotedOpt = i === 0 ? { quoted: msg } : {};
      if (item.kind === 'audio') {
        await sock.sendMessage(remoteJid, { audio: item.buffer, mimetype: 'audio/mpeg' }, quotedOpt);
      } else if (item.kind === 'image') {
        await sock.sendMessage(remoteJid, { image: item.buffer }, quotedOpt);
      } else if (item.kind === 'gif') {
        await sock.sendMessage(remoteJid, { video: item.buffer, gifPlayback: true, mimetype: 'video/mp4' }, quotedOpt);
      } else {
        await sock.sendMessage(remoteJid, { video: item.buffer }, quotedOpt);
      }
    }
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error(`Gagal mengunduh (${cmd}):`, err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: 'Gagal mengunduh media. Pastikan link/judul valid, publik, dan ukuran file di bawah 50 MB.' },
      { quoted: msg }
    );
  }
}
