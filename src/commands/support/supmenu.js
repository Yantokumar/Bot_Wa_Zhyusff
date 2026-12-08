import { BOT_NAME, isOwner } from '../../config.js';
import { sendMenuWithBanner } from '../../utils/message.js';

export async function handleSupMenu({ sock, remoteJid, msg, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(
      remoteJid,
      { text: 'Menu ini khusus untuk penggunaan pribadi Owner.' },
      { quoted: msg }
    );
    return;
  }

  const supMenuText = [
    '╔════════════════════════╗',
    `      🎓 *SUPPORT MENU ${BOT_NAME.toUpperCase()}* 🎓`,
    '╚════════════════════════╝',
    '',
    '┌ ◦ *PENGOLAH BERKAS & ILOVEPDF 📄 :*',
    '│ ◦ Foto ke PDF 1 Halaman (.topdf [nama_file])',
    '│ ◦ Kumpul Foto Jadi 1 PDF (.topdf add → .topdf buat [nama])',
    '│ ◦ Scan Dokumen CamScanner (.docscan [warna])',
    '│ ◦ Gabung Banyak PDF (.mergepdf add → .mergepdf buat [nama])',
    '│ ◦ Potong Halaman PDF (.splitpdf 1-5)',
    '│ ◦ Kompres Ukuran PDF (.komprespdf [ringan|sedang|kuat])',
    '│ ◦ PDF ke Gambar PNG (.pdf2img [halaman])',
    '│ ◦ Putar Halaman PDF (.rotatepdf <90|180|270> [hal])',
    '│ ◦ Kunci / Buka Password PDF (.lockpdf / .unlockpdf <pass>)',
    '│ ◦ Ekstrak Teks dari PDF (.pdf2text [halaman])',
    '└ - - - - - - - - - - - - - - - - - - - - ◦',
    '',
    '┌ ◦ *JARINGAN & KONVERTER 💻 :*',
    '│ ◦ Kalkulator Subnet IP (.subnet <IP/CIDR>)',
    '│ ◦ Konverter & Hash (.kode <biner|hex|b64|md5|sha256> <teks>)',
    '└ - - - - - - - - - - - - - - - - - - - - ◦',
  ].join('\n');

  await sendMenuWithBanner(sock, remoteJid, msg, supMenuText);
}
