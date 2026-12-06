import { BOT_NAME, normalizePhoneNumber } from '../../config.js';
import { getGroupStatus, isGroupJid } from '../../utils/groupAuth.js';
import {
  clearUserMenfess,
  findMenfessSession,
  findMenfessSessionById,
  saveMenfessSession,
} from '../../utils/menfessStore.js';
import { reactMessage, unwrapMessage } from '../../utils/message.js';

function getSenderTargetJid(msg, senderJid) {
  const senderNumber = normalizePhoneNumber(
    msg?.key?.participantAlt || msg?.key?.remoteJidAlt || senderJid
  );
  return {
    senderNumber,
    replyTargetJid: senderNumber ? `${senderNumber}@s.whatsapp.net` : senderJid,
  };
}

async function forwardMenfessReply(sock, remoteJid, msg, replyText, senderNumber, replyTargetJid, session) {
  const fromBase = normalizePhoneNumber(session.fromJid);
  const partnerJid = senderNumber === fromBase ? session.toJid : session.fromJid;

  await reactMessage(sock, remoteJid, msg, '⏳');
  try {
    const sent = await sock.sendMessage(partnerJid, {
      text: [
        '💌 *Balasan Menfess (Anonim)*',
        '',
        `"${replyText}"`,
        '',
        '📌 *Cara membalas:* Tekan *Balas (Reply)* pada pesan ini lalu ketik balasanmu (atau ketik *.balas <pesan>*).',
        '🛑 *Mengakhiri:* Ketik *.tolak* jika tidak ingin melanjutkan percakapan.',
      ].join('\n'),
    });
    await saveMenfessSession(sent?.key?.id, replyTargetJid, partnerJid);
    await reactMessage(sock, remoteJid, msg, '✅');
  } catch (err) {
    console.error('Gagal mengirim balasan menfess:', err);
    await reactMessage(sock, remoteJid, msg, '❌');
    await sock.sendMessage(
      remoteJid,
      { text: '❌ *BALASAN GAGAL*\nTidak dapat mengirim balasan menfess saat ini. Pastikan sesi menfess masih aktif.' },
      { quoted: msg }
    );
  }
}

/**
 * Meneruskan balasan otomatis jika user langsung me-reply pesan menfess dari bot tanpa prefix .balas.
 */
export async function handleMenfessDirectReply({ sock, remoteJid, msg, text, senderJid }) {
  if (!text || text.startsWith('.')) return false;
  const m = unwrapMessage(msg.message);
  const quotedId = m?.extendedTextMessage?.contextInfo?.stanzaId || '';
  if (!quotedId) return false;

  const session = await findMenfessSessionById(quotedId);
  if (!session) return false;

  const { senderNumber, replyTargetJid } = getSenderTargetJid(msg, senderJid);
  await forwardMenfessReply(sock, remoteJid, msg, text, senderNumber, replyTargetJid, session);
  return true;
}

export async function handleMenfess({ sock, remoteJid, msg, cmd, args, senderJid }) {
  const { senderNumber, replyTargetJid } = getSenderTargetJid(msg, senderJid);

  if (cmd === '.stopmenfess' || cmd === '.tolak') {
    const m = unwrapMessage(msg.message);
    const quotedId = m?.extendedTextMessage?.contextInfo?.stanzaId || '';
    const cleared = await clearUserMenfess(replyTargetJid, quotedId);
    await sock.sendMessage(
      remoteJid,
      {
        text: cleared
          ? 'Sesi menfess ditutup. Kamu tidak akan menerima balasan dari sesi ini lagi.'
          : 'Tidak ada sesi menfess aktif.',
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === '.balas') {
    if (!args) {
      await sock.sendMessage(
        remoteJid,
        { text: '💬 *BALAS MENFESS (.balas)*\nMasukkan isi balasanmu.\nContoh: *.balas Makasih ya!*' },
        { quoted: msg }
      );
      return;
    }

    const m = unwrapMessage(msg.message);
    const quotedId = m?.extendedTextMessage?.contextInfo?.stanzaId || '';
    const session = await findMenfessSession(replyTargetJid, quotedId);

    if (!session) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Tidak ada pesan menfess yang ditemukan untuk dibalas. Balas (reply) langsung pesan menfess dari bot.' },
        { quoted: msg }
      );
      return;
    }

    await forwardMenfessReply(sock, remoteJid, msg, args, senderNumber, replyTargetJid, session);
    return;
  }

  // .menfess <nomor> <pesan>
  const [rawTarget, ...rest] = args ? args.split(/\s+/) : [];
  const messageText = rest.join(' ').trim();
  const targetNum = normalizePhoneNumber(rawTarget || '');

  if (!targetNum || targetNum.length < 8 || !messageText) {
    await sock.sendMessage(
      remoteJid,
      {
        text: 'Format: *.menfess <nomor> <pesan>*\nContoh: *.menfess 08123456789 Semangat hari ini ya!*',
      },
      { quoted: msg }
    );
    return;
  }

  if (targetNum === senderNumber) {
    await sock.sendMessage(
      remoteJid,
      { text: '🙃 Tidak bisa mengirim menfess ke nomormu sendiri! Masukkan nomor tujuan orang lain.' },
      { quoted: msg }
    );
    return;
  }

  const targetJid = `${targetNum}@s.whatsapp.net`;
  const inGroup = isGroupJid(remoteJid);

  if (inGroup) {
    try {
      const { isBotAdmin } = await getGroupStatus(sock, remoteJid, senderJid);
      if (isBotAdmin) {
        await sock.sendMessage(remoteJid, { delete: msg.key });
      }
    } catch {
      // Abaikan jika gagal memeriksa status admin / menghapus pesan
    }
  } else {
    await reactMessage(sock, remoteJid, msg, '⏳');
  }

  try {
    const sent = await sock.sendMessage(targetJid, {
      text: [
        '💌 *Pesan Menfess (Anonim)*',
        `_Dikirim oleh seseorang melalui ${BOT_NAME}._`,
        '',
        `"${messageText}"`,
        '',
        '📌 *Cara membalas:* Tekan *Balas (Reply)* pada pesan ini lalu ketik balasanmu (pesan tanpa reply tidak akan diteruskan).',
        '🛑 *Mengakhiri:* Ketik *.tolak* atau *.stopmenfess* jika tidak ingin diganggu.',
      ].join('\n'),
    });
    await saveMenfessSession(sent?.key?.id, replyTargetJid, targetJid);

    if (inGroup) {
      await sock.sendMessage(replyTargetJid, {
        text: `✅ Menfess anonim berhasil dikirim ke *${targetNum}*!\n_Lain kali kirim *.menfess* langsung lewat chat pribadi (DM) bot agar lebih aman._`,
      });
    } else {
      await reactMessage(sock, remoteJid, msg, '✅');
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Menfess anonim berhasil dikirim ke *${targetNum}*!` },
        { quoted: msg }
      );
    }
  } catch (err) {
    console.error('Gagal mengirim menfess:', err);
    if (inGroup) {
      await sock.sendMessage(replyTargetJid, {
        text: '❌ *MENFESS GAGAL TERKIRIM*\nPastikan nomor tujuan aktif di WhatsApp dan diawali kode negara (mis. `628xxx`).',
      });
    } else {
      await reactMessage(sock, remoteJid, msg, '❌');
      await sock.sendMessage(
        remoteJid,
        { text: '❌ *MENFESS GAGAL TERKIRIM*\nPastikan nomor tujuan aktif di WhatsApp dan diawali kode negara (mis. `628xxx`).' },
        { quoted: msg }
      );
    }
  }
}
