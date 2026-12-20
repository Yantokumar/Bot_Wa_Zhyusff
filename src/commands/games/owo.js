import { isOwner } from '../../config.js';
import { getOwoConfig, getOwoProfile, getOwoUserKey, updateOwoProfile } from '../../utils/owoStore.js';
import { handleOwoCasino } from './owoCasino.js';
import { handleOwoCombat } from './owoCombat.js';
import { handleOwoEconomy } from './owoEconomy.js';
import { handleOwoSultan } from './owoSultan.js';
import { ensureAllowedGameGroup, formatCoins, formatCooldown, reply } from './owoShared.js';
import { handleOwoZoo } from './owoZoo.js';

const JAIL_DURATION_MS = 24 * 60 * 60_000;

export async function handleOwoGame(ctx) {
  if (!(await ensureAllowedGameGroup(ctx.sock, ctx.remoteJid, ctx.msg, ctx.senderJid))) {
    return;
  }

  const owoConfig = await getOwoConfig();
  if (owoConfig.locked && !isOwner(ctx.senderJid, ctx.msg)) {
    await reply(
      ctx.sock,
      ctx.remoteJid,
      ctx.msg,
      '🔒 *GAME OWO SEDANG DIKUNCI*\nOwner sedang menonaktifkan sementara seluruh fitur game OwO. Coba lagi nanti!'
    );
    return;
  }

  const userKey = getOwoUserKey(ctx.senderJid, ctx.msg);
  const name = ctx.msg.pushName || userKey;
  let profile = await getOwoProfile(userKey, name);
  const now = Date.now();

  if (profile.loan && now > profile.loan.dueAt) {
    const overdue = profile.loan;
    profile = await updateOwoProfile(userKey, (p) => {
      p.jailedUntil = now + JAIL_DURATION_MS;
      p.loan = null;
    });
    await reply(
      ctx.sock,
      ctx.remoteJid,
      ctx.msg,
      `🚔 *MASUK PENJARA 1 HARI!*\nPinjaman bank sebesar *${formatCoins(overdue.totalDue)}* sudah melewati jatuh tempo!\n🔒 Kamu tidak bisa menggunakan fitur OwO selama *24 jam* sebagai hukuman.`
    );
    return;
  }

  if ((profile.jailedUntil || 0) > now) {
    await reply(
      ctx.sock,
      ctx.remoteJid,
      ctx.msg,
      `🚔 *KAMU SEDANG DI PENJARA*\nKamu terkena hukuman telat bayar pinjaman bank.\n⏳ Bebas dalam: *${formatCooldown(profile.jailedUntil - now)}*`
    );
    return;
  }

  const fullCtx = { ...ctx, userKey, name, profile };

  if (await handleOwoEconomy(fullCtx)) return;
  if (await handleOwoSultan(fullCtx)) return;
  if (await handleOwoZoo(fullCtx)) return;
  if (await handleOwoCombat(fullCtx)) return;
  await handleOwoCasino(fullCtx);
}
