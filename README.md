<p align="center">
  <img src="./assets/icon.jpg" alt="Murchaa Icon" width="180" style="border-radius: 16px;" />
</p>

<h1 align="center">Murchaa (WhatsApp Bot)</h1>

<p align="center">
  Bot WhatsApp multifungsi berbasis <b>Node.js (ESM)</b> dan <code>@whiskeysockets/baileys</code> dengan fitur stiker otomatis (termasuk <b>Sound Sticker</b>), pengelola grup lengkap, pengunduh media sosial, menfess anonim, pengingat, serta utilitas AI.
</p>

---

## Teknologi Utama

- **Runtime:** Node.js (ESM) & Python 3 (`requirements.txt`)
- **WhatsApp API:** `@whiskeysockets/baileys`
- **Pengolahan Gambar & WebP:** `sharp`, `node-webpmux`, `@imgly/background-removal-node`, `opencv-python-headless`, `python-barcode`, `Pillow`, `numpy`
- **Pengolahan Video & Audio:** `ffmpeg-static`
- **Downloader Media:** `yt-dlp-exec`
- **Terminal & Logger:** `qrcode-terminal`, `pino`

---

## Struktur Proyek

```text
Bot_wa/
├── assets/
│   └── icon.jpg              # Ikon proyek
├── index.js                  # Entry point: koneksi Baileys, QR/Pairing Code, reconnect, scheduler & router pesan
├── package.json
├── requirements.txt          # Dependensi Python (.readqr, .barcode, .sisip, .bacasisip)
├── .env.example              # Template environment variable
└── src/
    ├── config.js             # Konstanta global bot, watermark timestamp stiker, saluran & validasi OWNER_NUMBER
    ├── python/
    │   └── media_tools.py    # Worker Python untuk scan QR, barcode Code128, dan steganografi LSB
    ├── commands/
    │   ├── index.js          # Router perintah & cooldown (.menu)
    │   ├── media/            # Stiker & Media
    │   ├── group/            # Pengelola Grup
    │   ├── downloader/       # Downloader Media
    │   ├── games/            # Mini Games Kuis (.tebakkata, .susunkata, .lengkapikata, .tebakemoji, .bts) & OwO RPG
    │   ├── support/          # PDF Suite, DocScan & NetTools (Khusus Owner)
    │   ├── utils/            # AI, Menfess, Reminder, Pelacak Link & Utilitas
    │   └── owner/            # Kontrol Khusus Owner
    ├── services/
    │   ├── media.js          # Konversi WebP/MP4/MP3/OGG Opus, bratvid, meme, nobg, HD, EXIF
    │   ├── pythonBridge.js   # Bridge Node.js ↔ Python (lintas OS Windows & Linux)
    │   ├── downloader.js     # Unduh TikTok (video/slide), IG (reels/carousel), FB, X, YouTube
    │   └── ai.js             # Google TTS, Google Translate, dan Gemini API
    └── utils/
        ├── afkStore.js       # Penyimpanan status AFK (data/afk.json)
        ├── botStore.js       # Penyimpanan mode bot & daftar ban (data/bot.json)
        ├── groupAuth.js      # Validasi admin grup, admin bot, dan target JID
        ├── groupModeration.js# Anti-link, anti-toxic, anti-spam, AFK & jadwal grup otomatis
        ├── groupStore.js     # Penyimpanan pengaturan & warn grup (data/groups.json)
        ├── groupWarn.js      # Logika peringatan 3× auto-kick
        ├── menfessStore.js   # Penyimpanan sesi menfess anonim (data/menfess.json)
        ├── message.js        # Unwrap viewOnce/ephemeral, reaksi emoji & pembaca pesan
        ├── owoStore.js       # Penyimpanan profil, 60 hewan, gelar, misi & bank OwO (data/owo.json)
        ├── reminderStore.js  # Penyimpanan & scheduler pengingat (data/reminders.json)
        └── soundSticker.js   # Hook proto.Message.encode untuk WhatsApp Sound Sticker
```

---

## Daftar Fitur

### 1. Stiker & Media 🎨
- `.s` / `.stiker` — Foto/video menjadi stiker WebP 512×512 (video bersuara otomatis menjadi **Sound Sticker**).
- `.mixsound` — Menggabungkan foto/stiker + Voice Note/audio menjadi satu Sound Sticker custom.
- `.nobg` / `.removebg` — Menghapus background foto secara otomatis menjadi stiker transparan (lokal tanpa API key).
- `.hd` — Mempertajam dan melakukan upscale ringan gambar secara lokal.
- `.brat <teks>` / `.bratvid <teks>` — Stiker teks gaya brat (statis & animasi kata demi kata).
- `.meme <atas> | <bawah>` — Membuat stiker meme klasik dari foto/stiker.
- `.ttp <teks>` / `.qc <teks>` / `.iqc <teks>` — Stiker teks transparan dan gelembung chat (*WhatsApp* & *iPhone*).
- `.swm <pack>|<author>` / `.snwm` — Mengubah atau menghapus watermark EXIF stiker.
- `.toimg` / `.tovideo` / `.tomp3` / `.tovn` — Konversi antar format stiker, gambar, video, MP3, dan Voice Note.
- `.naikanvolume [dB]` / `.mute` / `.kompres` — Perbesar volume VN/audio, hapus suara video, dan kompres foto/video.
- `.readqr` / `.barcode <teks>` — Pindai QR Code dari foto dan buat gambar barcode Code128 (Python).
- `.sisip <teks>` / `.bacasisip` — Sembunyikan dan baca pesan rahasia di dalam piksel gambar PNG (steganografi LSB Python).
- `.tourl` — Mengunggah media ke link publik (`catbox.moe`).

### 2. Pengelola Grup 👥 (Khusus Admin)
- `.hidetag <pesan>` / `.tagall [pesan]` — Mention seluruh anggota grup.
- `.welcome on/off` / `.goodbye on/off` — Sambutan & perpisahan otomatis.
- `.setwelcome <teks>` / `.setgoodbye <teks>` — Teks kustom dengan placeholder `@user` dan `@group`.
- `.antilink on/warn/off` — Hapus link grup lain (opsi `warn` memberi `+1 warn`).
- `.antitoxic on/off` & `.badword add/del/list` — Filter kata terlarang + auto-warn.
- `.antispam on/off` — Deteksi pesan beruntun (flood) + auto-warn.
- `.bukaauto HH:MM` / `.tutupauto HH:MM` — Jadwal buka/tutup grup otomatis setiap hari.
- `.grup buka/tutup`, `.infogrup`, `.linkgrup`, `.resetlink`, `.kick`, `.add`, `.promote`, `.demote`, `.warn` (3× auto-kick), `.del` (hapus pesan bot).

### 3. Downloader 📥
- `.tt <link>` — Unduh video maupun slide foto TikTok.
- `.ig <link>` — Unduh Reels, video, maupun carousel foto Instagram.
- `.fb <link>` / `.x <link>` — Unduh video Facebook & X/Twitter.
- `.play <judul>` — Cari dan unduh audio YouTube langsung dari judul lagu.
- `.ytmp3 <link>` / `.ytmp4 <link>` — Unduh audio MP3 atau video MP4 YouTube (maks. 50 MB).

### 4. AI & Utilitas 🤖
- `.afk [alasan]` / `.listafk` — Tandai status AFK dan lihat daftar pengguna yang sedang AFK.
- `.reminder <waktu> <pesan>` — Pengingat otomatis dengan mention saat waktu tiba (`list` / `del`).
- `.ceklink <url>` / `.shortlink <url>` — Lacak tujuan asli link pendek & buat link pendek gratis.
- `.menfess <nomor> <pesan>` — Kirim pesan rahasia anonim (mendukung balas langsung via reply dan `.tolak`).
- `.tts [kode] <teks>` / `.tr <kode> [teks/reply]` — Text-to-Speech & terjemahan teks.
- `.ai [pertanyaan/reply]`, `.ringkas`, `.transcribe` — Asisten AI (mendukung reply pesan teks tanpa ketik ulang), ringkasan teks, dan transkrip Voice Note (opsional, memerlukan `GEMINI_API_KEY`).
- `.ping`, `.info`, `.owner`, `.report <pesan>`, `.menu` / `.help`.

### 5. Mini Games (OwO & Kuis) 🎮
- **Kuis Kata, Emoji & BTS:**
  - `.tebakkata` / `.susunkata` / `.lengkapikata` — Tebak kata, acak huruf, dan lengkapi kata berpetunjuk dari bank **223 soal unik** (`tebakkataBank.json`).
  - `.tebakemoji` — Tebak kata/film/makanan dari kombinasi emoji.
  - `.bts [mudah|normal|susah]` — Kuis khusus BTS dengan **600 soal** (200 soal per tingkat kesulitan di `btsBank.json`) dan hadiah bertingkat.
  - `.nyerah` — Hentikan sesi kuis yang sedang berjalan.
- **OwO Ekonomi, Bank & Profil:**
  - `.cash` / `.dompet` & `.profil [@user]` — Cek saldo dompet & bank, progress bar XP/level, gelar, partner, dan buff aktif.
  - `.bank`, `.deposit <jumlah|all>` (`.dep`), `.withdraw <jumlah|all>` (`.wd`) — Brankas koin yang aman dari `.rob` (kapasitas naik +500 🪙 tiap level).
  - `.daily` & `.work` / `.kerja` — Klaim harian ber-streak & kerja sampingan ber-cooldown 10 menit.
  - `.shop` & `.buy <kode>` (`.beli`) — Toko item (`charm`, `shield`, `drink`, `xpboost`, `elixir`).
  - `.give @user <jumlah>` & `.topkoin` — Transfer koin (mendukung resolusi `@lid` grup) & papan peringkat kekayaan.
- **OwO Koleksi & Progresi:**
  - `.hunt` / `.berburu` — Berburu **60 jenis hewan** (*Common* hingga *Legendary*).
  - `.zoo`, `.sell <nama|rarity|all>`, `.dex`, `.giftpet @user <hewan>` — Lihat koleksi terkelompok, jual per nama/rarity, cek ensiklopedia `X/60`, dan kirim hewan ke teman.
  - `.sacrifice <hewan|all>` & `.fusion <hewan>` — Tukar hewan jadi 1.5× XP atau gabungkan 3 hewan sama menjadi 1 hewan rarity di atasnya.
  - `.pet <hewan>` / `.equip`, `.quest` / `.misi`, `.claimtitle` / `.title` — Pasang partner (+10% XP `.hunt` & +15% power), selesaikan misi harian, dan klaim gelar pencapaian.
- **OwO Pertarungan & Kasino:**
  - `.battle`, `.duel @user [taruhan]` (`.acc` / `.terima`), `.boss` / `.boss attack`, `.rob @user` — Lawan monster, duel PvP, Boss Raid grup ber-MVP, dan copet koin.
  - `.slot`, `.cf <h|t>`, `.dice` / `.dadu`, `.rps <batu|gunting|kertas>`, `.bj <taruhan>` (`.hit` / `.stand`), `.pray`, `.gacha` / `.crate` — Mini game taruhan, Blackjack, berkah koin, dan Mystery Crate.

### 6. Owner 👑 (`.menuowner`)
- `.self` / `.public` — Alihkan mode bot antara privat (hanya Owner) dan publik.
- `.modemaintenance <waktu|off>` — Alihkan semua fitur ke pesan peringatan maintenance (dengan foto ikon bot + estimasi waktu).
- `.autoread on/off` — Aktifkan/matikan centang biru otomatis pada pesan masuk.
- `.anticall on/off` — Tolak panggilan suara/video masuk secara otomatis.
- `.setprefix <simbol>` — Ubah prefix perintah secara dinamis (default `.`).
- `.setsaluran <link|id|reply> | <nama>` — Atur saluran WhatsApp untuk tombol header di setiap balasan bot.
- `.setwm <pack>|<author>` — Ubah watermark default seluruh stiker dari chat.
- `.backupdata` — Kirim seluruh file data JSON (`data/*.json`) ke DM Owner.
- `.ban @user` / `.unban @user` / `.banlist` — Blokir/buka blokir pengguna pengganggu.
- `.bc <pesan>` — Broadcast pengumuman ke seluruh grup aktif.
- `.listgrup` / `.leavegrup <nomor>` / `.join <link>` — Kelola daftar grup bot.
- `.setppbot` / `.setbio <teks>` — Ubah foto profil dan bio bot dari chat.
- `.update [force]` — Tarik update terbaru dari GitHub, instal dependensi Node/Python baru, dan restart via PM2.
- `.sysinfo` / `.cekserver` — Cek penggunaan RAM, CPU, dan uptime server.

### 7. Support Menu 🎓 (`.supmenu`, Khusus Pribadi Owner)
- `.topdf [nama_file]` / `.topdf add` → `.topdf buat [nama_file]` — Ubah 1 atau banyak foto catatan/tugas menjadi dokumen PDF siap upload (Python Pillow).
- `.docscan [warna]` — Rapikan foto kertas/dokumen miring & berbayang menjadi hasil scan bersih ala CamScanner (Python OpenCV).
- `.mergepdf` / `.splitpdf <halaman>` — Gabung banyak file PDF atau potong halaman tertentu (PyMuPDF).
- `.komprespdf [ringan|sedang|kuat]` — Perkecil ukuran file PDF sebelum upload.
- `.pdf2img [halaman]` / `.pdf2text [halaman]` — Ubah halaman PDF jadi gambar PNG atau ekstrak teksnya.
- `.rotatepdf <90|180|270> [hal]` / `.lockpdf <pass>` / `.unlockpdf <pass>` — Putar halaman, kunci, atau buka password PDF.
- `.subnet <IP/CIDR>` / `.kode <biner|hex|b64|md5|sha256> <teks>` — Kalkulator subnetting jaringan dan konverter/hash cepat.

---

## Cara Menjalankan

1. **Instal dependensi Node.js & Python:**
   ```bash
   npm install
   pip install -r requirements.txt
   ```
   *(Di Linux/Ubuntu/Armbian terbaru, gunakan `pip3 install --break-system-packages -r requirements.txt` jika diperlukan).*
2. **Konfigurasi `.env`:**
   Salin `.env.example` menjadi `.env`, lalu sesuaikan `OWNER_NUMBER` dan `CHANNEL_URL` (isi `GEMINI_API_KEY` jika ingin memakai `.ai`, `.ringkas`, `.transcribe`):
   ```env
   OWNER_NUMBER=081366404212
   CHANNEL_URL=https://whatsapp.com/channel/0029Vb9FAIVDOQIa5w3q1Q0k
   GEMINI_API_KEY=
   ```
3. **Jalankan bot:**
   ```bash
   npm start
   ```
4. **Scan QR Code** yang muncul di terminal menggunakan WhatsApp (**Perangkat Tertaut**).
