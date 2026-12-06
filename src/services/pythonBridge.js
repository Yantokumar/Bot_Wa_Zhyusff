import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const MEDIA_SCRIPT = path.resolve('src', 'python', 'media_tools.py');
const PDF_SCRIPT = path.resolve('src', 'python', 'pdf_tools.py');

async function execPython(args, scriptPath = MEDIA_SCRIPT) {
  const candidates = process.platform === 'win32'
    ? ['python', 'py', 'python3']
    : ['python3', 'python'];

  let lastErr = null;
  for (const bin of candidates) {
    try {
      const { stdout } = await execFileAsync(bin, [scriptPath, ...args], {
        timeout: 45_000,
        maxBuffer: 8 * 1024 * 1024,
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

export async function scanDocumentImage(imageBuffer, { colorMode = false } = {}) {
  return withTmpDir('wa-docscan', async (dir) => {
    const inPath = path.join(dir, 'input.jpg');
    const outPath = path.join(dir, 'scanned.jpg');
    await fs.writeFile(inPath, imageBuffer);
    const res = await execPython(['docscan', inPath, outPath, colorMode ? 'color' : 'bw']);
    if (!res.ok) return res;
    const buffer = await fs.readFile(outPath);
    return { ok: true, buffer, cropped: Boolean(res.cropped) };
  });
}

export async function imagesToPdf(imageBuffers) {
  return withTmpDir('wa-topdf', async (dir) => {
    const outPath = path.join(dir, 'output.pdf');
    const inPaths = await Promise.all(
      imageBuffers.map(async (buf, idx) => {
        const p = path.join(dir, `page-${String(idx).padStart(3, '0')}.png`);
        await fs.writeFile(p, buf);
        return p;
      })
    );
    const res = await execPython(['topdf', outPath, ...inPaths]);
    if (!res.ok) return res;
    const buffer = await fs.readFile(outPath);
    return { ok: true, buffer, pages: res.pages || imageBuffers.length };
  });
}

export async function mergePdfs(pdfBuffers) {
  return withTmpDir('wa-pdfmerge', async (dir) => {
    const outPath = path.join(dir, 'merged.pdf');
    const inPaths = await Promise.all(
      pdfBuffers.map(async (buf, idx) => {
        const p = path.join(dir, `doc-${String(idx).padStart(3, '0')}.pdf`);
        await fs.writeFile(p, buf);
        return p;
      })
    );
    const res = await execPython(['merge', outPath, ...inPaths], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function splitPdf(pdfBuffer, pageSpec) {
  return withTmpDir('wa-pdfsplit', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'split.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['split', inPath, outPath, pageSpec], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function compressPdf(pdfBuffer, level = 'sedang') {
  return withTmpDir('wa-pdfcomp', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'compressed.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['compress', inPath, outPath, level], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function pdfToImages(pdfBuffer, pageSpec = 'all') {
  return withTmpDir('wa-pdf2img', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outDir = path.join(dir, 'pages');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['pdf2img', inPath, outDir, pageSpec], PDF_SCRIPT);
    if (!res.ok) return res;
    const buffers = await Promise.all((res.paths || []).map((p) => fs.readFile(p)));
    return { ok: true, buffers, totalPages: res.total_pages };
  });
}

export async function rotatePdf(pdfBuffer, angle, pageSpec = 'all') {
  return withTmpDir('wa-pdfrot', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'rotated.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['rotate', inPath, outPath, String(angle), pageSpec], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function lockPdf(pdfBuffer, password) {
  return withTmpDir('wa-pdflock', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'locked.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['lock', inPath, outPath, password], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function unlockPdf(pdfBuffer, password) {
  return withTmpDir('wa-pdfunlock', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    const outPath = path.join(dir, 'unlocked.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    const res = await execPython(['unlock', inPath, outPath, password], PDF_SCRIPT);
    if (!res.ok) return res;
    return { ok: true, buffer: await fs.readFile(outPath), pages: res.pages };
  });
}

export async function pdfToText(pdfBuffer, pageSpec = 'all') {
  return withTmpDir('wa-pdf2txt', async (dir) => {
    const inPath = path.join(dir, 'input.pdf');
    await fs.writeFile(inPath, pdfBuffer);
    return execPython(['pdf2text', inPath, pageSpec], PDF_SCRIPT);
  });
}
