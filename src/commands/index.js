import { isOwner, normalizePhoneNumber } from '../config.js';
import { handleDownloader } from './downloader/downloader.js';
import { handleOwoGame } from './games/owo.js';
import { handlePanelOwner } from './games/panelOwner.js';
import { handleTebakKata } from './games/tebakkata.js';
import { handleGroupCommand } from './group/group.js';
import { handleGroupAdmin } from './group/groupAdmin.js';
import { handleHd } from './media/hd.js';
import { handleKompres } from './media/kompres.js';
import { handleMeme } from './media/meme.js';
import { handleMixSound } from './media/mixsound.js';
import { handleMute } from './media/mute.js';
import { handleNoBg } from './media/nobg.js';
import { handleQrAndBarcode } from './media/qrbarcode.js';
import { handleStegano } from './media/stegano.js';
import { handleSticker } from './media/sticker.js';
import { handleSwm } from './media/swm.js';
import { handleTextSticker } from './media/textSticker.js';
import { handleToImg } from './media/toimg.js';
import { handleToMp3 } from './media/tomp3.js';
import { handleToVideo } from './media/tovideo.js';
import { handleToVnAndVolume } from './media/tovn.js';
import { handleToUrl } from './media/tourl.js';
import { handleOwnerCommand } from './owner/owner.js';
import { handleSupportDocs } from './support/docTools.js';
import { handleNetTools } from './support/netTools.js';
import { handlePdfSuite } from './support/pdfSuite.js';
import { handleSupMenu } from './support/supmenu.js';
import { handleAfk } from './utils/afk.js';
import { handleAiAndUtils } from './utils/ai.js';
import { handleCekLink } from './utils/ceklink.js';
import { handleInfo } from './utils/info.js';
import { handleMenfess } from './utils/menfess.js';
import { handleMenu } from './utils/menu.js';
import { handlePing } from './utils/ping.js';
import { handleReminder } from './utils/reminder.js';
import { handleOwnerAndReport } from './utils/report.js';
import { handleShortlink } from './utils/shortlink.js';

const COMMANDS = {
  '.menu': handleMenu,
  '.panelowner': handlePanelOwner,
  '.help': handleMenu,
  '.ping': handlePing,
  '.info': handleInfo,
  '.owner': handleOwnerAndReport,
  '.report': handleOwnerAndReport,
  '.afk': handleAfk,
  '.listafk': handleAfk,
  '.reminder': handleReminder,
  '.ceklink': handleCekLink,
  '.shortlink': handleShortlink,
  '.s': handleSticker,
  '.stiker': handleSticker,
  '.nobg': handleNoBg,
  '.removebg': handleNoBg,
  '.mixsound': handleMixSound,
  '.brat': handleTextSticker,
  '.bratvid': handleTextSticker,
  '.ttp': handleTextSticker,
  '.qc': handleTextSticker,
  '.iqc': handleTextSticker,
  '.meme': handleMeme,
  '.mute': handleMute,
  '.kompres': handleKompres,
  '.readqr': handleQrAndBarcode,
  '.barcode': handleQrAndBarcode,
  '.sisip': handleStegano,
  '.bacasisip': handleStegano,
  '.swm': handleSwm,
  '.snwm': handleSwm,
  '.hd': handleHd,
  '.tourl': handleToUrl,
  '.toimg': handleToImg,
  '.tovideo': handleToVideo,
  '.tomp3': handleToMp3,
  '.tovn': handleToVnAndVolume,
  '.naikanvolume': handleToVnAndVolume,
  '.hidetag': handleGroupCommand,
  '.tagall': handleGroupCommand,
  '.welcome': handleGroupCommand,
  '.setwelcome': handleGroupCommand,
  '.goodbye': handleGroupCommand,
  '.setgoodbye': handleGroupCommand,
  '.antilink': handleGroupCommand,
  '.antitoxic': handleGroupCommand,
  '.filter': handleGroupCommand,
  '.badword': handleGroupCommand,
  '.antispam': handleGroupCommand,
  '.bukaauto': handleGroupCommand,
  '.tutupauto': handleGroupCommand,
  '.infogrup': handleGroupCommand,
  '.linkgrup': handleGroupCommand,
  '.resetlink': handleGroupCommand,
  '.del': handleGroupCommand,
  '.grup': handleGroupCommand,
  '.kick': handleGroupAdmin,
  '.add': handleGroupAdmin,
  '.promote': handleGroupAdmin,
  '.demote': handleGroupAdmin,
  '.warn': handleGroupAdmin,
  '.tt': handleDownloader,
  '.ig': handleDownloader,
  '.fb': handleDownloader,
  '.x': handleDownloader,
  '.pin': handleDownloader,
  '.pinterest': handleDownloader,
  '.play': handleDownloader,
  '.ytmp3': handleDownloader,
  '.ytmp4': handleDownloader,
  '.tts': handleAiAndUtils,
  '.tr': handleAiAndUtils,
  '.ai': handleAiAndUtils,
  '.ringkas': handleAiAndUtils,
  '.transcribe': handleAiAndUtils,
  '.tebakkata': handleTebakKata,
  '.susunkata': handleTebakKata,
  '.lengkapikata': handleTebakKata,
  '.tebakemoji': handleTebakKata,
  '.bts': handleTebakKata,
  '.nyerah': handleTebakKata,
  '.menfess': handleMenfess,
  '.balas': handleMenfess,
  '.stopmenfess': handleMenfess,
  '.tolak': handleMenfess,
  '.menuowner': handleOwnerCommand,
  '.ownermenu': handleOwnerCommand,
  '.update': handleOwnerCommand,
  '.restart': handleOwnerCommand,
  '.reboot': handleOwnerCommand,
  '.self': handleOwnerCommand,
  '.public': handleOwnerCommand,
  '.modemaintenance': handleOwnerCommand,
  '.autoread': handleOwnerCommand,
  '.anticall': handleOwnerCommand,
  '.setprefix': handleOwnerCommand,
  '.setsaluran': handleOwnerCommand,
  '.setwm': handleOwnerCommand,
  '.backupdata': handleOwnerCommand,
  '.backupserver': handleOwnerCommand,
  '.backupnow': handleOwnerCommand,
  '.listbackup': handleOwnerCommand,
  '.restorebackup': handleOwnerCommand,
  '.ceklog': handleOwnerCommand,
  '.sessionlog': handleOwnerCommand,
  '.sysinfo': handleOwnerCommand,
  '.cekserver': handleOwnerCommand,
  '.listgrup': handleOwnerCommand,
  '.leavegrup': handleOwnerCommand,
  '.join': handleOwnerCommand,
  '.setppbot': handleOwnerCommand,
  '.setbio': handleOwnerCommand,
  '.ban': handleOwnerCommand,
  '.unban': handleOwnerCommand,
  '.banlist': handleOwnerCommand,
  '.bc': handleOwnerCommand,
  '.supmenu': handleSupMenu,
  '.topdf': handleSupportDocs,
  '.docscan': handleSupportDocs,
  '.mergepdf': handlePdfSuite,
  '.splitpdf': handlePdfSuite,
  '.komprespdf': handlePdfSuite,
  '.pdf2img': handlePdfSuite,
  '.rotatepdf': handlePdfSuite,
  '.lockpdf': handlePdfSuite,
  '.unlockpdf': handlePdfSuite,
  '.pdf2text': handlePdfSuite,
  '.subnet': handleNetTools,
  '.kode': handleNetTools,
  '.cash': handleOwoGame,
  '.dompet': handleOwoGame,
  '.daily': handleOwoGame,
  '.hunt': handleOwoGame,
  '.berburu': handleOwoGame,
  '.zoo': handleOwoGame,
  '.sell': handleOwoGame,
  '.battle': handleOwoGame,
  '.slot': handleOwoGame,
  '.cf': handleOwoGame,
  '.coinflip': handleOwoGame,
  '.dice': handleOwoGame,
  '.dadu': handleOwoGame,
  '.rps': handleOwoGame,
  '.suit': handleOwoGame,
  '.pray': handleOwoGame,
  '.rob': handleOwoGame,
  '.bj': handleOwoGame,
  '.blackjack': handleOwoGame,
  '.hit': handleOwoGame,
  '.stand': handleOwoGame,
  '.shop': handleOwoGame,
  '.shopsultan': handleOwoGame,
  '.belisultan': handleOwoGame,
  '.buy': handleOwoGame,
  '.beli': handleOwoGame,
  '.sacrifice': handleOwoGame,
  '.fusion': handleOwoGame,
  '.duel': handleOwoGame,
  '.quest': handleOwoGame,
  '.misi': handleOwoGame,
  '.pet': handleOwoGame,
  '.equip': handleOwoGame,
  '.boss': handleOwoGame,
  '.gacha': handleOwoGame,
  '.crate': handleOwoGame,
  '.work': handleOwoGame,
  '.kerja': handleOwoGame,
  '.claimtitle': handleOwoGame,
  '.title': handleOwoGame,
  '.dex': handleOwoGame,
  '.profil': handleOwoGame,
  '.profile': handleOwoGame,
  '.giftpet': handleOwoGame,
  '.bank': handleOwoGame,
  '.deposit': handleOwoGame,
  '.dep': handleOwoGame,
  '.withdraw': handleOwoGame,
  '.wd': handleOwoGame,
  '.pinjam': handleOwoGame,
  '.loan': handleOwoGame,
  '.bayar': handleOwoGame,
  '.payloan': handleOwoGame,
  '.acc': handleOwoGame,
  '.terima': handleOwoGame,
  '.give': handleOwoGame,
  '.topkoin': handleOwoGame,
  '.hujan': handleOwoGame,
  '.giveaway': handleOwoGame,
  '.klaim': handleOwoGame,
  '.ambil': handleOwoGame,
  '.topdermawan': handleOwoGame,
  '.flex': handleOwoGame,
  '.aset': handleOwoGame,
  '.bisnis': handleOwoGame,
  '.beliaset': handleOwoGame,
  '.upgradeaset': handleOwoGame,
  '.klaimaset': handleOwoGame,
  '.panen': handleOwoGame,
};

const COOLDOWN_MS = 10_000;
const COOLDOWN_COMMANDS = new Set(['.menu']);
const cooldowns = new Map();

function checkCooldown(cmd, senderJid, msg) {
  if (!COOLDOWN_COMMANDS.has(cmd) || isOwner(senderJid, msg)) {
    return 0;
  }
  const userKey = normalizePhoneNumber(
    msg?.key?.participantAlt || msg?.key?.remoteJidAlt || senderJid
  ) || senderJid;

  const now = Date.now();
  const expiresAt = cooldowns.get(userKey) || 0;
  if (now < expiresAt) {
    return Math.ceil((expiresAt - now) / 1000);
  }

  if (cooldowns.size > 500) {
    for (const [k, exp] of cooldowns) {
      if (exp <= now) cooldowns.delete(k);
    }
  }
  cooldowns.set(userKey, now + COOLDOWN_MS);
  return 0;
}

export function hasCommand(cmd) {
  return Boolean(COMMANDS[cmd]);
}

export async function dispatchCommand(cmd, ctx) {
  const handler = COMMANDS[cmd];
  if (!handler) return false;

  const remainingSec = checkCooldown(cmd, ctx.senderJid, ctx.msg);
  if (remainingSec > 0) {
    await ctx.sock.sendMessage(
      ctx.remoteJid,
      { text: `⏳ Tunggu *${remainingSec} detik* sebelum memakai *.menu* lagi.` },
      { quoted: ctx.msg }
    );
    return true;
  }

  await handler(ctx);
  return true;
}
