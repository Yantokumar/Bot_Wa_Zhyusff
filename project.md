# Bot Zhyusff (WhatsApp Bot)

Bot WhatsApp multifungsi berbasis Node.js (ESM) menggunakan `@whiskeysockets/baileys` dengan fokus utama pada pembuatan stiker otomatis (termasuk **Sound Sticker**), pengelola grup, pengunduh media sosial, serta utilitas AI.

- **Nama Bot:** Bot Zhyusff
- **Watermark Stiker Default:** Pack `Bot Zhyusff` | Author `Dibuat: DD/MM/YYYY HH:mm` (waktu pembuatan stiker)

---

## Teknologi & Dependensi

- **Runtime:** Node.js (ESM, `"type": "module"`)
- **WhatsApp API:** `@whiskeysockets/baileys` (`^7.0.0-rc14`)
- **Pengolahan Gambar & WebP:** `sharp` (`^0.35.6`), `node-webpmux` (`^3.2.1`)
- **Pengolahan Video & Audio:** `ffmpeg-static` (`^5.3.0`)
- **Media Downloader:** `yt-dlp-exec` (`^1.0.2`)
- **Terminal & Logger:** `qrcode-terminal` (`^0.12.0`), `pino` (`^10.4.0`)

---

## Struktur Proyek

```text
Bot_wa/
├── index.js                      # Entry point: koneksi Baileys, QR, reconnect, event grup & pesan
├── package.json                  # Konfigurasi proyek & daftar dependensi
├── .env.example                  # Contoh file environment (GEMINI_API_KEY)
├── auth_info/                    # Folder sesi login WhatsApp (otomatis dibuat saat scan QR)
├── data/
│   └── groups.json               # Penyimpanan pengaturan grup (welcome, antilink, warn)
└── src/
    ├── config.js                 # Konstanta global bot, watermark stiker, dan batas ukuran
    ├── commands/
    │   ├── index.js              # Router perintah (dispatchCommand)
    │   ├── media/                # Stiker & Media (.s, .mixsound, .nobg, .hd, .brat, .bratvid, .meme, .ttp, .qc, .swm, .snwm, .tourl, .toimg, .tovideo, .tomp3, .tovn, .naikanvolume)
    │   ├── group/                # Pengelola Grup (.hidetag, .tagall, .welcome, .goodbye, .antilink, .antitoxic, .antispam, .bukaauto, .tutupauto, .grup, .kick, .add, .promote, .demote, .warn)
    │   ├── downloader/           # Downloader (.tt, .ig, .ytmp3, .ytmp4)
    │   ├── utils/                # AI & Utilitas (.menu, .ping, .info, .afk, .reminder, .ceklink, .menfess, .ai, .ringkas, .transcribe, .tts, .tr)
    │   ├── games/                # Mini Games OwO & Kuis (.tebakkata, .susunkata, .tebakemoji, .bts, .daily, .cash, .hunt, .zoo, .sell, .battle, .slot, .cf, .give, .topkoin)
    │   ├── support/              # Support Menu Pribadi (.supmenu, .topdf, .docscan, .mergepdf, .splitpdf, .komprespdf, .pdf2img, .rotatepdf, .lockpdf, .unlockpdf, .pdf2text)
    │   └── owner/                # Owner (.self, .public, .ban, .unban, .banlist, .bc)
    ├── services/
    │   ├── media.js              # Konversi gambar/video/audio ke WebP, MP4, MP3, PNG, dan EXIF
    │   ├── downloader.js         # Unduh media TikTok, Instagram, YouTube via yt-dlp-exec
    │   └── ai.js                 # Google TTS, Google Translate, dan Gemini API (dengan retry)
    └── utils/
        ├── message.js            # Unwrap pesan viewOnce/ephemeral, baca perintah & target media
        ├── soundSticker.js       # Patch proto.Message.encode untuk WhatsApp Sound Sticker (field 134)
        ├── groupAuth.js          # Cek admin grup, admin bot, dan ekstraksi target JID/nomor
        └── groupStore.js         # Baca/tulis data grup & hitungan warn di data/groups.json
```

---

## Daftar Fitur & Perintah

### 1. Stiker & Edit Media
- **`.s` / `.stiker`** — Mengubah foto atau video menjadi stiker WebP 512×512 (crop otomatis **1:1 fokus di tengah**). Untuk video bersuara, audio diekstrak ke OGG Opus dan dikirim sebagai **WhatsApp Sound Sticker**. Untuk pesan audio/voice note, dibuatkan stiker kartu gelombang suara.
- **`.brat <teks>`** — Stiker teks gaya brat (background putih `#FFFFFF`, teks hitam).
- **`.ttp <teks>`** — Stiker teks putih dengan outline hitam transparan.
- **`.qc <teks>`** — Stiker gelembung chat (Quoted Chat) bergaya WhatsApp.
- **`.swm <pack>|<author>`** — Mengganti nama pack dan author pada stiker yang di-reply.
- **`.toimg`** — Mengubah stiker menjadi gambar PNG.
- **`.tovideo`** — Mengubah stiker animasi WebP menjadi video MP4.
- **`.tomp3`** — Mengambil audio dari video menjadi file MP3.

### 2. Pengelola Grup (Khusus Admin)
- **`.hidetag <pesan>`** — Mengirim pengumuman dengan mention tersembunyi ke seluruh anggota.
- **`.tagall [pesan]`** — Mention seluruh anggota grup secara terlihat.
- **`.welcome on/off`** — Mengaktifkan/mematikan sambutan otomatis saat anggota baru masuk.
- **`.antilink on/off`** — Menghapus otomatis pesan berisi tautan grup WhatsApp lain (non-admin).
- **`.grup buka/tutup`** — Membuka atau menutup izin kirim pesan di grup.
- **`.kick @user`** — Mengeluarkan anggota dari grup (tag atau reply pesan).
- **`.add <nomor>`** — Menambahkan nomor ke grup (mendukung format `08...` atau `628...`).
- **`.promote @user` / `.demote @user`** — Menjadikan atau mencabut status admin.
- **`.warn @user`** — Memberi peringatan kepada anggota; jika mencapai **3/3**, bot otomatis mengeluarkan anggota tersebut.

### 3. Downloader
- **`.tt <link>`** — Mengunduh video TikTok.
- **`.ig <link>`** — Mengunduh video/Reels Instagram.
- **`.ytmp3 <link>`** — Mengunduh audio MP3 dari YouTube.
- **`.ytmp4 <link>`** — Mengunduh video MP4 dari YouTube (maks. 50 MB).

### 4. Utilitas & AI
- **`.tts <teks>`** — Mengubah teks menjadi Voice Note (bahasa Indonesia).
- **`.tr <kode_bahasa> <teks>`** — Menerjemahkan teks (contoh: `.tr en selamat pagi`).
- **`.ai <pertanyaan>`** — Tanya jawab menggunakan Gemini API (`gemini-3.8-flash` dengan fallback otomatis ke `gemini-3.5-flash-lite`).
- **`.ping`** — Mengecek kecepatan respon dan waktu aktif bot.
- **`.info`** — Menampilkan info bot, versi Node.js, dan uptime.
- **`.menu`** / **`.help`** — Menampilkan seluruh daftar perintah.

---

## Cara Menjalankan

1. Pasang dependensi (jika belum):
   ```powershell
   npm install
   ```
2. *(Opsional untuk `.ai`)* Salin `.env.example` menjadi `.env`, lalu isi `GEMINI_API_KEY`:
   ```env
   GEMINI_API_KEY=isi_api_key_anda
   ```
3. Jalankan bot:
   ```powershell
   npm start
   ```
4. Scan **QR Code** yang muncul di terminal menggunakan WhatsApp (**Perangkat Tertaut**).

---

## Catatan Teknis

- **Versi WhatsApp Web:** Menggunakan `fetchLatestWaWebVersion()` agar selalu memakai revisi live WhatsApp Web terbaru dan menghindari error koneksi `405`.
- **Kompresi Stiker Video:** `videoToSticker` otomatis menyesuaikan durasi (maks. 8 detik), FPS, dan kualitas agar ukuran file WebP tetap di bawah **900 KB** sesuai batas WhatsApp.
- **Sound Sticker:** Menggunakan hook `proto.Message.encode` di [src/utils/soundSticker.js](file:///c:/Users/MSI%20THIN/LabHome/Bot_wa/src/utils/soundSticker.js) untuk membungkus `StickerMessage` + `AudioMessage` (maks. ~950 KB) ke field protokol `134`.
- **Hosting:** Bot ini memerlukan koneksi WebSocket yang aktif terus-menerus serta penyimpanan persisten untuk `auth_info/` dan `data/groups.json`, sehingga **tidak cocok untuk platform serverless seperti Vercel** dan lebih tepat dijalankan di **VPS, Panel Pterodactyl, Koyeb, atau Termux (Android)**.
