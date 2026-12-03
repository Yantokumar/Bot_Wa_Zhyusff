import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PYTHON_SCRIPT = path.resolve('src', 'python', 'media_tools.py');

async function execPython(args) {
  const candidates = process.platform === 'win32'
    ? ['python', 'py', 'python3']
    : ['python3', 'python'];

  let lastErr = null;
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(bin, [PYTHON_SCRIPT, ...args], {
        timeout: 25_000,
        maxBuffer: 4 * 1024 * 1024,
      });
      return JSON.parse(stdout.trim());
    } catch (err) {
      if (err?.code === 'ENOENT') {
        lastErr = err;
        continue;
      }
      if (err?.stdout) {
        try {
          return JSON.parse(String(err.stdout).trim());
        } catch {
          // Lanjut lempar error asli
        }
      }
      throw err;
    }
  }
  throw lastErr || new Error('Python tidak ditemukan di sistem.');
}

async function withTmpDir(prefix, fn) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const dir = path.join(os.tmpdir(), `${prefix}-${id}`);
  await fs.mkdir(dir, { recursive: true });
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

export async function readQrFromBuffer(imageBuffer) {
  return withTmpDir('wa-qr', async (dir) => {
    const inPath = path.join(dir, 'qr.png');
    await fs.writeFile(inPath, imageBuffer);
    return execPython(['readqr', inPath]);
  });
}

export async function generateBarcodeBuffer(text) {
  return withTmpDir('wa-bar', async (dir) => {
    const outPath = path.join(dir, 'barcode.png');
    const res = await execPython(['barcode', text, outPath]);
    if (!res.ok) return res;
    const buffer = await fs.readFile(res.path || outPath);
    return { ok: true, buffer };
  });
}

export async function hideMessageInImage(imageBuffer, secretText) {
  return withTmpDir('wa-steg-in', async (dir) => {
    const inPath = path.join(dir, 'input.png');
    const outPath = path.join(dir, 'secret.png');
    await fs.writeFile(inPath, imageBuffer);
    const b64 = Buffer.from(secretText, 'utf8').toString('base64');
    const res = await execPython(['sisip', inPath, b64, outPath]);
    if (!res.ok) return res;
    const buffer = await fs.readFile(outPath);
    return { ok: true, buffer };
  });
}

export async function readMessageFromImage(imageBuffer) {
  return withTmpDir('wa-steg-out', async (dir) => {
    const inPath = path.join(dir, 'input.png');
    await fs.writeFile(inPath, imageBuffer);
    return execPython(['bacasisip', inPath]);
  });
}
