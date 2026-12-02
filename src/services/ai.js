/**
 * Mengubah teks menjadi audio MP3 menggunakan Google Translate TTS.
 */
export async function textToSpeech(text, lang = 'id') {
  const trimmed = text.slice(0, 200);
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(trimmed)}&tl=${encodeURIComponent(lang)}&client=tw-ob`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });
  if (!res.ok) {
    throw new Error(`TTS gagal (${res.status})`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Menerjemahkan teks ke bahasa target menggunakan endpoint Google Translate.
 */
export async function translateText(targetLang, text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Translate gagal (${res.status})`);
  }
  const data = await res.json();
  const translated = (data?.[0] || []).map((item) => item?.[0] || '').join('');
  const detectedLang = data?.[2] || 'auto';
  return { translated, detectedLang };
}

/**
 * Mengirim pertanyaan (dan opsional media inlineData) ke Gemini API.
 * Memerlukan GEMINI_API_KEY di environment / .env.
 */
export async function askGemini(prompt, { inlineData = null } = {}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const parts = [];
  if (inlineData?.data && inlineData?.mimeType) {
    parts.push({ inlineData });
  }
  parts.push({ text: prompt });

  const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  let lastError = null;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!reply) {
          throw new Error('Respons AI kosong.');
        }
        return reply.trim();
      }

      const errText = await res.text();
      lastError = new Error(`Gemini API error (${res.status}): ${errText}`);

      if (res.status === 503 || res.status === 429) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      break;
    }
  }

  throw lastError;
}
