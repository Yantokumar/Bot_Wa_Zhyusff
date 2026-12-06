import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { askGemini, textToSpeech, translateText } from '../../services/ai.js';
import { getQuotedText, getTargetMedia, reactMessage } from '../../utils/message.js';

const TTS_LANGS = new Set([
  'id', 'en', 'ja', 'ko', 'ar', 'zh', 'zh-cn', 'zh-tw',
  'es', 'fr', 'de', 'it', 'pt', 'ru', 'th', 'vi', 'ms',
  'jv', 'su', 'nl', 'tr', 'pl', 'hi',
]);

async function handleGeminiError(sock, remoteJid, msg, err) {
  await reactMessage(sock, remoteJid, msg, '❌');
  if (err.message === 'NO_API_KEY') {
    await sock.sendMessage(
      remoteJid,
      { text: 'Fitur AI belum aktif. Isi *GEMINI_API_KEY=...* di file *.env* terlebih dahulu.' },
      { quoted: msg }
    );
    return;
  }
  console.error('Gemini AI error:', err);
  await sock.sendMessage(
    remoteJid,
    { text: '❌ *GAGAL MEMPROSES AI*\nTerjadi kendala saat menghubungi layanan AI. Coba lagi beberapa saat lagi.' },
    { quoted: msg }
  );
}

export async function handleAiAndUtils({ sock, remoteJid, msg, logger, cmd, args }) {
  if (cmd === '.tts') {
    const tokens = args ? args.split(/\s+/) : [];
    const first = (tokens[0] || '').toLowerCase();
    const quotedText = getQuotedText(msg);

    let lang = 'id';
    let text = args;

    if (TTS_LANGS.has(first) && (tokens.length > 1 || quotedText)) {
      lang = first;
      text = tokens.slice(1).join(' ').trim() || quotedText;
    } else if (!text && quotedText) {
      text = quotedText;
    }

    if (!text) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Contoh: *.tts Halo semuanya* atau *.tts en Hello world* (bisa juga reply pesan teks)' },
        { quoted: msg }
      );
      return;
    }

    try {
      const mp3Buffer = await textToSpeech(text, lang);
      await sock.sendMessage(
        remoteJid,
        { audio: mp3Buffer, mimetype: 'audio/mpeg', ptt: true },
        { quoted: msg }
      );
    } catch (err) {
      console.error('TTS error:', err);
      await sock.sendMessage(
        remoteJid,
        { text: '❌ *TTS GAGAL*\nGagal membuat suara Text-to-Speech. Pastikan teks tidak terlalu panjang dan kode bahasanya benar.' },
        { quoted: msg }
      );
    }
    return;
  }

  if (cmd === '.tr') {
    const [targetLang, ...rest] = args ? args.split(/\s+/) : [];
    const text = rest.join(' ').trim() || getQuotedText(msg);

    if (!targetLang || !text) {
      await sock.sendMessage(
        remoteJid,
        {
          text: 'Format: *.tr <kode_bahasa> <teks>*\nAtau balas pesan teks dengan *.tr <kode_bahasa>*\nContoh: *.tr en selamat pagi*',
        },
        { quoted: msg }
      );
      return;
    }

    try {
      const { translated, detectedLang } = await translateText(targetLang, text);
      await sock.sendMessage(
        remoteJid,
        { text: `*Terjemahan (${detectedLang} → ${targetLang}):*\n${translated}` },
        { quoted: msg }
      );
    } catch (err) {
      console.error('Translate error:', err);
      await sock.sendMessage(
        remoteJid,
        { text: '❌ *TERJEMAHAN GAGAL*\nGagal menerjemahkan teks tersebut. Periksa kembali kode bahasa tujuan (mis. `en`, `id`, `ja`, `ko`).' },
        { quoted: msg }
      );
    }
    return;
  }

  if (cmd === '.ringkas' || cmd === '.transcribe') {
    const target = getTargetMedia(msg);
    if (target?.content?.audioMessage) {
      await reactMessage(sock, remoteJid, msg, '⏳');
      try {
        const audioBuffer = await downloadMediaMessage(target.rawMessage, 'buffer', {}, { logger });
        const rawMime = target.content.audioMessage.mimetype || 'audio/ogg';
        const mimeType = rawMime.split(';')[0].trim() || 'audio/ogg';
        const prompt = cmd === '.ringkas'
          ? 'Transkrip audio ini ke dalam teks secara akurat, lalu berikan ringkasan poin-poin utamanya dalam bahasa yang sama.'
          : 'Transkrip seluruh ucapan dalam audio ini menjadi teks yang rapi dan akurat dalam bahasa aslinya.';

        const result = await askGemini(prompt, {
          inlineData: {
            mimeType,
            data: audioBuffer.toString('base64'),
          },
        });
        await sock.sendMessage(remoteJid, { text: result }, { quoted: msg });
        await reactMessage(sock, remoteJid, msg, '✅');
      } catch (err) {
        await handleGeminiError(sock, remoteJid, msg, err);
      }
      return;
    }

    const text = args || getQuotedText(msg);
    if (!text) {
      await sock.sendMessage(
        remoteJid,
        { text: `Balas pesan teks panjang atau Voice Note dengan *${cmd}*, atau ketik *${cmd} <teks>*` },
        { quoted: msg }
      );
      return;
    }

    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const prompt = `Ringkas teks berikut menjadi poin-poin yang jelas, padat, dan mudah dipahami dalam bahasa yang sama:\n\n${text}`;
      const result = await askGemini(prompt);
      await sock.sendMessage(remoteJid, { text: result }, { quoted: msg });
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      await handleGeminiError(sock, remoteJid, msg, err);
    }
    return;
  }

  if (cmd === '.ai') {
    const quotedText = getQuotedText(msg);
    const prompt = args && quotedText
      ? `${args}\n\nPesan yang dibalas:\n${quotedText}`
      : (args || quotedText);

    if (!prompt) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Contoh: *.ai jelaskan apa itu fotosintesis* atau balas pesan teks dengan *.ai*' },
        { quoted: msg }
      );
      return;
    }
    await reactMessage(sock, remoteJid, msg, '⏳');
    try {
      const answer = await askGemini(prompt);
      await sock.sendMessage(remoteJid, { text: answer }, { quoted: msg });
      await reactMessage(sock, remoteJid, msg, '✅');
    } catch (err) {
      await handleGeminiError(sock, remoteJid, msg, err);
    }
  }
}
