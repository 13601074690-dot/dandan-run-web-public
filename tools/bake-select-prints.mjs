import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const PORT = 4184;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.resolve('public/assets/ui/select-prints');

const EXPECTED_NATIVE_SIZE = {
  splat: 1024,
  disc: 1024,
  orbit: 1024,
  shock: 512,
};

async function startViteServer() {
  const viteBin = path.resolve('node_modules/vite/bin/vite.js');
  const child = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk.toString(); });
  child.stderr.on('data', (chunk) => { logs += chunk.toString(); });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Vite exited early (${child.exitCode}):\n${logs}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/`);
      if (res.ok) return child;
    } catch {
      // Server still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  child.kill();
  throw new Error(`Timed out waiting for Vite on ${BASE_URL}:\n${logs}`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const vite = await startViteServer();
let browser;

try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });

  await page.route(`${BASE_URL}/__bake.html`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>',
    });
  });

  await page.goto(`${BASE_URL}/__bake.html`, { waitUntil: 'domcontentloaded' });

  const rendered = await page.evaluate(async () => {
    const [{ CHARACTERS }, { paintSelectPrintCanvases, SELECT_PRINT_LAYERS }] = await Promise.all([
      import('/src/config/characters.ts'),
      import('/src/render/select-backdrop.ts'),
    ]);

    const items = [];
    for (const character of CHARACTERS) {
      const canvases = paintSelectPrintCanvases(character);
      for (const layer of SELECT_PRINT_LAYERS) {
        const canvas = canvases[layer];
        items.push({
          id: character.id,
          layer,
          width: canvas.width,
          height: canvas.height,
          pngBase64: canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''),
        });
      }
    }
    return items;
  });

  if (errors.length > 0) {
    throw new Error(`Browser errors during bake:\n${errors.join('\n')}`);
  }

  let total1024Bytes = 0;
  let total512Bytes = 0;
  const manifest = [];

  for (const item of rendered) {
    const expected = EXPECTED_NATIVE_SIZE[item.layer];
    if (item.width !== expected || item.height !== expected) {
      throw new Error(`Unexpected native dimensions for ${item.id}-${item.layer}: ${item.width}x${item.height} (expected ${expected}x${expected})`);
    }
    const pngBuffer = Buffer.from(item.pngBase64, 'base64');

    const desktopName = `${item.id}-${item.layer}@1024.webp`;
    const desktopPath = path.join(OUT_DIR, desktopName);
    await sharp(pngBuffer)
      .webp({ lossless: true, effort: 6 })
      .toFile(desktopPath);
    const desktopSize = fs.statSync(desktopPath).size;
    total1024Bytes += desktopSize;

    const mobileW = Math.round(item.width / 2);
    const mobileH = Math.round(item.height / 2);
    const mobileName = `${item.id}-${item.layer}@512.webp`;
    const mobilePath = path.join(OUT_DIR, mobileName);
    await sharp(pngBuffer)
      .resize(mobileW, mobileH, { kernel: 'lanczos3' })
      .webp({ lossless: true, effort: 6 })
      .toFile(mobilePath);
    const mobileSize = fs.statSync(mobilePath).size;
    total512Bytes += mobileSize;

    manifest.push({
      desktopName,
      desktopDim: `${item.width}x${item.height}`,
      desktopBytes: desktopSize,
      mobileName,
      mobileDim: `${mobileW}x${mobileH}`,
      mobileBytes: mobileSize,
    });
  }

  console.log(`Baked ${manifest.length * 2} WebP files into ${OUT_DIR}:`);
  for (const entry of manifest) {
    console.log(
      `  ${entry.desktopName.padEnd(26)} (${entry.desktopDim}) ${(entry.desktopBytes / 1024).toFixed(1).padStart(6)} KiB  |  ` +
      `${entry.mobileName.padEnd(25)} (${entry.mobileDim}) ${(entry.mobileBytes / 1024).toFixed(1).padStart(6)} KiB`,
    );
  }
  console.log(`Total @1024 tier: ${(total1024Bytes / 1024).toFixed(1)} KiB (${total1024Bytes} bytes)`);
  console.log(`Total @512  tier: ${(total512Bytes / 1024).toFixed(1)} KiB (${total512Bytes} bytes)`);
  console.log(`Total combined  : ${((total1024Bytes + total512Bytes) / 1024).toFixed(1)} KiB (${total1024Bytes + total512Bytes} bytes)`);
} finally {
  if (browser) await browser.close();
  if (vite && vite.exitCode === null) vite.kill();
}
