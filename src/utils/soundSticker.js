import { createHash } from 'node:crypto';
import { proto } from '@whiskeysockets/baileys';
import protobuf from 'protobufjs/minimal.js';

const { Writer } = protobuf;
const pendingSoundAudios = new Map();
let hookInstalled = false;

/**
 * Patch sementara proto.Message.encode agar stiker WebP yang memiliki audio
 * dikemas ke struktur WhatsApp Sound Sticker (field 134 -> 1 -> 26 + audio di field 26).
 */
export function installSoundStickerHook() {
  if (hookInstalled) return;
  hookInstalled = true;

  const originalEncode = proto.Message.encode.bind(proto.Message);

  proto.Message.encode = (message, writer) => {
    const stickerMsg = message?.stickerMessage;
    const shaKey = stickerMsg?.fileSha256
      ? Buffer.from(stickerMsg.fileSha256).toString('base64')
      : null;
    const audioBytes = shaKey ? pendingSoundAudios.get(shaKey) : null;

    if (!audioBytes) {
      return originalEncode(message, writer);
    }

    const w = writer || Writer.create();
    const cleanMessage = { ...message };
    delete cleanMessage.stickerMessage;
    originalEncode(cleanMessage, w);

    const stickerBytes = proto.Message.StickerMessage.encode(stickerMsg).finish();
    const extra = Writer.create();
    extra.uint32((24 << 3) | 0).uint32(0);
    extra.uint32((26 << 3) | 2).bytes(audioBytes);
    const fullStickerBytes = Buffer.concat([stickerBytes, extra.finish()]);

    const innerMsg = Writer.create();
    innerMsg.uint32((26 << 3) | 2).bytes(fullStickerBytes);

    const wrapper = Writer.create();
    wrapper.uint32((1 << 3) | 2).bytes(innerMsg.finish());

    w.uint32((134 << 3) | 2).bytes(wrapper.finish());
    return w;
  };
}

export function registerPendingSoundAudio(stickerBuffer, audioMessage) {
  const shaKey = createHash('sha256').update(stickerBuffer).digest('base64');
  const audioBytes = proto.Message.AudioMessage.encode(audioMessage).finish();
  pendingSoundAudios.set(shaKey, audioBytes);
  return shaKey;
}

export function clearPendingSoundAudio(shaKey) {
  pendingSoundAudios.delete(shaKey);
}
