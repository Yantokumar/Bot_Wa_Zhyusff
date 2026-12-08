import { getOwoProfile, getOwoUserKey } from '../../utils/owoStore.js';
import { handleOwoCasino } from './owoCasino.js';
import { handleOwoCombat } from './owoCombat.js';
import { handleOwoEconomy } from './owoEconomy.js';
import { handleOwoZoo } from './owoZoo.js';

export async function handleOwoGame(ctx) {
  const userKey = getOwoUserKey(ctx.senderJid, ctx.msg);
  const name = ctx.msg.pushName || userKey;
  const profile = await getOwoProfile(userKey, name);
  const fullCtx = { ...ctx, userKey, name, profile };

  if (await handleOwoEconomy(fullCtx)) return;
  if (await handleOwoZoo(fullCtx)) return;
  if (await handleOwoCombat(fullCtx)) return;
  await handleOwoCasino(fullCtx);
}
