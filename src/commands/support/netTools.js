import { createHash } from 'node:crypto';
import { isOwner } from '../../config.js';

function intToIp(num) {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function calcSubnet(cidr) {
  const match = String(cidr || '').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/);
  if (!match) return null;

  const octets = match.slice(1, 5).map(Number);
  const prefix = Number(match[5]);
  if (octets.some((o) => o > 255) || prefix < 0 || prefix > 32) return null;

  const ipInt = (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0);
  const maskInt = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0);
  const networkInt = (ipInt & maskInt) >>> 0;
  const broadcastInt = (networkInt | (~maskInt >>> 0)) >>> 0;

  let usableHosts;
  let firstHost;
  let lastHost;
  if (prefix === 32) {
    usableHosts = 1;
    firstHost = networkInt;
    lastHost = networkInt;
  } else if (prefix === 31) {
    usableHosts = 2;
    firstHost = networkInt;
    lastHost = broadcastInt;
  } else {
    usableHosts = Math.max(0, 2 ** (32 - prefix) - 2);
    firstHost = (networkInt + 1) >>> 0;
    lastHost = (broadcastInt - 1) >>> 0;
  }

  return {
    cidr: `${octets.join('.')}/${prefix}`,
    network: intToIp(networkInt),
    broadcast: intToIp(broadcastInt),
    mask: intToIp(maskInt),
    firstHost: intToIp(firstHost),
    lastHost: intToIp(lastHost),
    usableHosts,
  };
}

export function convertCode(mode, text) {
  const m = mode.toLowerCase();
  if (m === 'biner' || m === 'bin') {
    if (/^\d+$/.test(text.trim())) {
      return BigInt(text.trim()).toString(2);
    }
    return [...Buffer.from(text, 'utf8')].map((b) => b.toString(2).padStart(8, '0')).join(' ');
  }
  if (m === 'hex') return Buffer.from(text, 'utf8').toString('hex');
  if (m === 'b64' || m === 'base64') return Buffer.from(text, 'utf8').toString('base64');
  if (m === 'unb64') return Buffer.from(text.trim(), 'base64').toString('utf8');
  if (m === 'md5') return createHash('md5').update(text).digest('hex');
  if (m === 'sha256') return createHash('sha256').update(text).digest('hex');
  return null;
}

export async function handleNetTools({ sock, remoteJid, msg, cmd, args, senderJid }) {
  if (!isOwner(senderJid, msg)) {
    await sock.sendMessage(remoteJid, { text: 'Fitur Support Menu ini khusus untuk Owner.' }, { quoted: msg });
    return;
  }

  if (cmd === '.subnet') {
    const info = calcSubnet(args);
    if (!info) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Format: *.subnet <IP/CIDR>*\nContoh: *.subnet 192.168.1.10/24*' },
        { quoted: msg }
      );
      return;
    }

    const reply = [
      `🌐 *SUBNET ${info.cidr}*`,
      `• *Network:* ${info.network}`,
      `• *Broadcast:* ${info.broadcast}`,
      `• *Subnet Mask:* ${info.mask}`,
      `• *Range Host:* ${info.firstHost} - ${info.lastHost}`,
      `• *Host Aktif:* ${info.usableHosts.toLocaleString('id-ID')}`,
    ].join('\n');
    await sock.sendMessage(remoteJid, { text: reply }, { quoted: msg });
    return;
  }

  if (cmd === '.kode') {
    const [mode = '', ...rest] = (args || '').trim().split(/\s+/);
    const input = rest.join(' ');
    const result = mode && input ? convertCode(mode, input) : null;

    if (result === null) {
      await sock.sendMessage(
        remoteJid,
        { text: 'Format: *.kode <biner|hex|b64|unb64|md5|sha256> <teks>*\nContoh: *.kode sha256 halo dunia*' },
        { quoted: msg }
      );
      return;
    }

    await sock.sendMessage(
      remoteJid,
      { text: `🔐 *${mode.toUpperCase()}:*\n${result}` },
      { quoted: msg }
    );
  }
}
