import { isOwner } from '../../config.js';
import { extractTargetUsers } from '../../utils/groupAuth.js';
import {
  getOwoConfig, getOwoUserKey, markDiscovered, resetOwoProfile,
  resolveOwoTargetKey, updateOwoConfig, updateOwoProfile,
} from '../../utils/owoStore.js';
import { findAnimalByQuery } from './owoShared.js';

const reply = (ctx, text, extra = {}) => ctx.sock.sendMessage(
  ctx.remoteJid, { text, ...extra }, { quoted: ctx.msg }
);
const SELF = new Set(['self', 'diri', 'me', 'saya']);

function help(config) {
  return `👑 *PANEL OWNER OWO*\n\n` +
    `Status: ${config.locked ? '🔒 Dikunci' : '🟢 Aktif'}\nXP multiplier: *${config.xpMultiplier}×*\n` +
    `Cooldown hunt: *${Math.round(config.huntCooldownMs / 1000)} detik*\nLuck global: *${config.globalLuck ? 'Aktif' : 'Nonaktif'}*\n\n` +
    `• *.panelowner lock on|off*\n• *.panelowner xp <0.5-10>*\n` +
    `• *.panelowner cooldown <2-300 detik>*\n• *.panelowner luck on|off*\n` +
    `• *.panelowner ownerluck @user|self <menit>* (maks. 1440)\n` +
    `• *.panelowner uang @user|self <jumlah>*\n` +
    `• *.panelowner pet @user|self <nama hewan> [jumlah]*\n` +
    `• *.panelowner reset @user* (hapus data OwO target)`;
}

export async function handlePanelOwner(ctx) {
  if (!isOwner(ctx.senderJid, ctx.msg)) {
    await reply(ctx, '⛔ Perintah ini hanya dapat digunakan oleh owner bot.');
    return;
  }
  const input = String(ctx.args || '').trim();
  const parts = input.split(/\s+/).filter(Boolean);
  const action = (parts[0] || '').toLowerCase();
  const value = (parts[1] || '').toLowerCase();
  if (!action || action === 'help' || action === 'status') {
    await reply(ctx, help(await getOwoConfig()));
    return;
  }
  if (action === 'lock' || action === 'luck') {
    if (!['on', 'off'].includes(value)) { await reply(ctx, `Format: *.panelowner ${action} on|off*`); return; }
    const config = await updateOwoConfig((cfg) => {
      if (action === 'lock') cfg.locked = value === 'on'; else cfg.globalLuck = value === 'on';
    });
    await reply(ctx, action === 'lock' ? `🔒 Game OwO ${config.locked ? 'dikunci' : 'dibuka kembali'}.` : `🍀 Luck global ${config.globalLuck ? 'diaktifkan' : 'dinonaktifkan'}.`);
    return;
  }
  if (action === 'xp') {
    const n = Number(parts[1]);
    if (!Number.isFinite(n) || n < 0.5 || n > 10) { await reply(ctx, 'Nilai XP harus angka *0.5 sampai 10*. Contoh: *.panelowner xp 2*'); return; }
    await updateOwoConfig((cfg) => { cfg.xpMultiplier = n; });
    await reply(ctx, `✨ XP hunt sekarang dikalikan *${n}×*.`); return;
  }
  if (action === 'cooldown') {
    const n = Number(parts[1]);
    if (!Number.isInteger(n) || n < 2 || n > 300) { await reply(ctx, 'Cooldown harus bilangan bulat *2 sampai 300 detik*.'); return; }
    await updateOwoConfig((cfg) => { cfg.huntCooldownMs = n * 1000; });
    await reply(ctx, `⏱️ Cooldown hunt sekarang *${n} detik*.`); return;
  }

  if (!['ownerluck', 'reset', 'uang', 'money', 'pet', 'givepet'].includes(action)) {
    await reply(ctx, help(await getOwoConfig())); return;
  }
  const selfTarget = SELF.has(value);
  const targets = selfTarget ? [] : extractTargetUsers(ctx.msg, input);
  if (!selfTarget && !targets.length) {
    await reply(ctx, `Format: *.panelowner ${action} @user${action === 'ownerluck' ? '|self <menit>' : action === 'uang' || action === 'money' ? '|self <jumlah>' : action === 'pet' || action === 'givepet' ? '|self <nama hewan> [jumlah]' : ''}*`); return;
  }
  const targetKey = selfTarget ? getOwoUserKey(ctx.senderJid, ctx.msg) : await resolveOwoTargetKey({ sock: ctx.sock, remoteJid: ctx.remoteJid, targetJid: targets[0] });
  if (!targetKey) { await reply(ctx, '❌ Tidak dapat menentukan akun target.'); return; }
  const notify = (text) => reply(ctx, text, selfTarget ? {} : { mentions: [targets[0]] });

  if (action === 'ownerluck') {
    const minutes = Number(parts.at(-1));
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) { await reply(ctx, 'Durasi harus bilangan bulat *1 sampai 1440 menit*. Contoh: *.panelowner ownerluck @user 30* atau *.panelowner ownerluck self 30*'); return; }
    await updateOwoProfile(targetKey, (p) => { p.ownerLuckUntil = Date.now() + minutes * 60_000; });
    await notify(`🌟 Owner luck aktif selama *${minutes} menit* untuk ${selfTarget ? 'akun owner' : `@${targetKey}`}.`); return;
  }
  if (action === 'uang' || action === 'money') {
    const amount = Number(parts.at(-1));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000) { await reply(ctx, 'Jumlah uang harus bilangan bulat positif (maks. 1.000.000.000.000). Contoh: *.panelowner uang @user 1000000*'); return; }
    const updated = await updateOwoProfile(targetKey, (p) => { p.coins = (p.coins || 0) + amount; });
    await notify(`💰 Berhasil menambahkan *${amount.toLocaleString('id-ID')} 🪙* untuk ${selfTarget ? 'akun owner' : `@${targetKey}`}\nSaldo sekarang: *${updated.coins.toLocaleString('id-ID')} 🪙*`); return;
  }
  if (action === 'pet' || action === 'givepet') {
    const cleanParts = input.replace(/@\S+/g, '').trim().split(/\s+/).filter(Boolean);
    const animalTokens = cleanParts.slice(selfTarget ? 2 : 1);
    const quantityToken = animalTokens.at(-1);
    const quantityGiven = /^\d+$/.test(quantityToken || '');
    const quantity = quantityGiven ? Number(quantityToken) : 1;
    const nameTokens = quantityGiven ? animalTokens.slice(0, -1) : animalTokens;
    const animal = findAnimalByQuery(nameTokens.join(' '));
    if (!animal || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) { await reply(ctx, 'Hewan tidak ditemukan atau jumlah tidak valid. Contoh: *.panelowner pet @user naga 1* (jumlah maks. 10.000)'); return; }
    await updateOwoProfile(targetKey, (p) => { p.zoo[animal.id] = (p.zoo[animal.id] || 0) + quantity; markDiscovered(p, animal.id); });
    await notify(`🎁 Berhasil memberi *${quantity}× ${animal.emoji} ${animal.name}* (${animal.rarity}) untuk ${selfTarget ? 'akun owner' : `@${targetKey}`}!`); return;
  }
  if (action === 'reset') {
    if (targetKey === getOwoUserKey(ctx.senderJid, ctx.msg)) { await reply(ctx, '⚠️ Untuk keamanan, panel tidak mengizinkan reset data OwO milik owner sendiri.'); return; }
    await resetOwoProfile(targetKey);
    await notify(`🧹 Data OwO target @${targetKey} telah direset.`);
  }
}
