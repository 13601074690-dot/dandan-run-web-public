// Generate crisp comic-style App Icons and Splash assets from Nannan's portrait
// for PWA (iOS Safari Add to Home Screen), Capacitor Android (mipmap + adaptive),
// and Capacitor iOS (AppIcon.appiconset + Splash.imageset).
//
// Run: node tools/generate-mobile-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const PORTRAIT_SRC = path.join(ROOT, 'web', 'assets', 'crew', 'nannan.webp');
const RES_DIR = path.join(ROOT, 'resources');
const PWA_DIR = path.join(ROOT, 'public', 'icons');
const IS_OPTIMIZED_VARIANT = process.argv.includes('--variant=optimized');

if (!fs.existsSync(PORTRAIT_SRC)) {
  console.error(`Portrait artwork not found: ${PORTRAIT_SRC}`);
  process.exit(1);
}

fs.mkdirSync(RES_DIR, { recursive: true });
fs.mkdirSync(PWA_DIR, { recursive: true });

function buildBackgroundSvg(size) {
  const cx = size / 2;
  const cy = size / 2;
  const rays = [];
  const count = 16;
  for (let i = 0; i < count; i += 1) {
    const a0 = (i / count) * Math.PI * 2;
    const a1 = ((i + 0.44) / count) * Math.PI * 2;
    const r = size * 0.9;
    const x1 = (cx + Math.cos(a0) * r).toFixed(1);
    const y1 = (cy + Math.sin(a0) * r).toFixed(1);
    const x2 = (cx + Math.cos(a1) * r).toFixed(1);
    const y2 = (cy + Math.sin(a1) * r).toFixed(1);
    rays.push(`<polygon points="${cx},${cy} ${x1},${y1} ${x2},${y2}" fill="#ffd92e" fill-opacity="0.22"/>`);
  }
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="46%" r="65%">
      <stop offset="0%" stop-color="#3b82ff"/>
      <stop offset="58%" stop-color="#1f4de0"/>
      <stop offset="100%" stop-color="#0d1738"/>
    </radialGradient>
    <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse">
      <circle cx="14" cy="14" r="4.2" fill="#070c1d" fill-opacity="0.16"/>
    </pattern>
  </defs>
  <rect width="${size}" height="${size}" fill="url(#bg)"/>
  ${rays.join('\n  ')}
  <rect width="${size}" height="${size}" fill="url(#dots)"/>
</svg>`);
}

function buildBadgeFrameSvg(size, radius, cx, cy, showShadow) {
  const outerR = radius + size * 0.045;
  const whiteR = radius + size * 0.022;
  const shadow = showShadow
    ? `<circle cx="${cx + size * 0.018}" cy="${cy + size * 0.024}" r="${outerR}" fill="#090b12" fill-opacity="0.72"/>`
    : '';
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  ${shadow}
  <circle cx="${cx}" cy="${cy}" r="${outerR}" fill="#111018"/>
  <circle cx="${cx}" cy="${cy}" r="${whiteR}" fill="#fff7e6"/>
  <circle cx="${cx}" cy="${cy}" r="${radius + size * 0.008}" fill="#111018"/>
</svg>`);
}

function buildRingStrokeSvg(size, radius, cx, cy) {
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="#111018" stroke-width="${Math.round(size * 0.018)}"/>
</svg>`);
}

async function renderCirclePortrait(diameter) {
  const mask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${diameter}" height="${diameter}">
      <circle cx="${diameter / 2}" cy="${diameter / 2}" r="${diameter / 2}" fill="#fff"/>
    </svg>`,
  );
  return sharp(PORTRAIT_SRC)
    .resize(diameter, diameter, { fit: 'cover', position: 'attention' })
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

function buildOptBadgeSvg(size) {
  const bw = Math.round(size * 0.34);
  const bh = Math.round(size * 0.145);
  const x = Math.round(size * 0.52);
  const y = Math.round(size * 0.69);
  const rx = Math.round(bh * 0.38);
  const fontSize = Math.round(bh * 0.62);
  const sw = Math.max(4, Math.round(size * 0.014));
  return Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect x="${x + Math.round(sw * 0.6)}" y="${y + Math.round(sw * 0.8)}" width="${bw}" height="${bh}" rx="${rx}" fill="#090b12" fill-opacity="0.75"/>
  <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="${rx}" fill="#ffd92e" stroke="#111018" stroke-width="${sw}"/>
  <text x="${x + bw / 2}" y="${y + bh * 0.72}" text-anchor="middle" font-family="Arial Black, Impact, sans-serif" font-weight="900" font-size="${fontSize}" fill="#111018" letter-spacing="3">OPT</text>
</svg>`);
}

async function composeIcon(size, portraitRatio, includeBackground, addOptBadge = false) {
  const cx = Math.round(size / 2);
  const cy = Math.round(size / 2);
  const diameter = Math.round(size * portraitRatio);
  const radius = Math.round(diameter / 2);
  const left = cx - radius;
  const top = cy - radius;

  const portraitBuf = await renderCirclePortrait(diameter);
  const frameBuf = buildBadgeFrameSvg(size, radius, cx, cy, true);
  const strokeBuf = buildRingStrokeSvg(size, radius, cx, cy);

  const base = includeBackground
    ? sharp(buildBackgroundSvg(size))
    : sharp({
        create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      });

  const layers = [
    { input: frameBuf, left: 0, top: 0 },
    { input: portraitBuf, left, top },
    { input: strokeBuf, left: 0, top: 0 },
  ];
  if (addOptBadge) {
    layers.push({ input: buildOptBadgeSvg(size), left: 0, top: 0 });
  }

  return base
    .composite(layers)
    .png()
    .toBuffer();
}

async function generateAll() {
  // 1. Master 1024x1024 icons in resources/
  const fullIcon1024 = await composeIcon(1024, 0.72, true, IS_OPTIMIZED_VARIANT);
  const adaptiveFg1024 = await composeIcon(1024, 0.56, false, IS_OPTIMIZED_VARIANT);
  const adaptiveBg1024 = await sharp(buildBackgroundSvg(1024)).png().toBuffer();

  if (!IS_OPTIMIZED_VARIANT) {
    fs.writeFileSync(path.join(RES_DIR, 'icon.png'), fullIcon1024);
    fs.writeFileSync(path.join(RES_DIR, 'icon-foreground.png'), adaptiveFg1024);
    fs.writeFileSync(path.join(RES_DIR, 'icon-background.png'), adaptiveBg1024);
  }

  // 2. Splash 2732x2732 (matches #05070d boot screen background)
  const splashBadge = await sharp(fullIcon1024).resize(512, 512).png().toBuffer();
  const splashMask = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
      <rect width="512" height="512" rx="116" ry="116" fill="#fff"/>
    </svg>`,
  );
  const roundedSplashBadge = await sharp(splashBadge)
    .composite([{ input: splashMask, blend: 'dest-in' }])
    .png()
    .toBuffer();
  const splashBuf = await sharp({
    create: { width: 2732, height: 2732, channels: 4, background: { r: 5, g: 7, b: 13, alpha: 1 } },
  })
    .composite([{ input: roundedSplashBadge, left: 1110, top: 1110 }])
    .png()
    .toBuffer();
  if (!IS_OPTIMIZED_VARIANT) {
    fs.writeFileSync(path.join(RES_DIR, 'splash.png'), splashBuf);

    // 3. PWA icons in public/icons/
    await sharp(fullIcon1024).resize(180, 180).png().toFile(path.join(PWA_DIR, 'apple-touch-icon.png'));
    await sharp(fullIcon1024).resize(192, 192).png().toFile(path.join(PWA_DIR, 'icon-192.png'));
    await sharp(fullIcon1024).resize(512, 512).png().toFile(path.join(PWA_DIR, 'icon-512.png'));
    const maskable512 = await composeIcon(512, 0.58, true, false);
    fs.writeFileSync(path.join(PWA_DIR, 'icon-maskable-512.png'), maskable512);
  }

  // 4. Sync Android mipmap & drawable splash if android/ exists
  const androidRes = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidRes)) {
    const densities = [
      ['mdpi', 48, 108],
      ['hdpi', 72, 162],
      ['xhdpi', 96, 216],
      ['xxhdpi', 144, 324],
      ['xxxhdpi', 192, 432],
    ];
    for (const [d, legacyPx, fgPx] of densities) {
      const dir = path.join(androidRes, `mipmap-${d}`);
      if (!fs.existsSync(dir)) continue;
      await sharp(fullIcon1024).resize(legacyPx, legacyPx).png().toFile(path.join(dir, 'ic_launcher.png'));
      const roundMask = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${legacyPx}" height="${legacyPx}">
          <circle cx="${legacyPx / 2}" cy="${legacyPx / 2}" r="${legacyPx / 2}" fill="#fff"/>
        </svg>`,
      );
      await sharp(fullIcon1024)
        .resize(legacyPx, legacyPx)
        .composite([{ input: roundMask, blend: 'dest-in' }])
        .png()
        .toFile(path.join(dir, 'ic_launcher_round.png'));
      await sharp(adaptiveFg1024).resize(fgPx, fgPx).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
    }
    const bgDrawableDir = path.join(androidRes, 'drawable');
    fs.mkdirSync(bgDrawableDir, { recursive: true });
    await sharp(adaptiveBg1024).resize(432, 432).png().toFile(path.join(bgDrawableDir, 'ic_launcher_background_img.png'));

    // Replace Capacitor default splash drawables with dark branded splash
    const splashTargets = [
      ['drawable', 480, 800],
      ['drawable-port-mdpi', 320, 480],
      ['drawable-port-hdpi', 480, 800],
      ['drawable-port-xhdpi', 720, 1280],
      ['drawable-port-xxhdpi', 960, 1600],
      ['drawable-port-xxxhdpi', 1280, 1920],
      ['drawable-land-mdpi', 480, 320],
      ['drawable-land-hdpi', 800, 480],
      ['drawable-land-xhdpi', 1280, 720],
      ['drawable-land-xxhdpi', 1600, 960],
      ['drawable-land-xxxhdpi', 1920, 1280],
    ];
    for (const [folder, w, h] of splashTargets) {
      const dir = path.join(androidRes, folder);
      if (!fs.existsSync(dir)) continue;
      await sharp(splashBuf).resize(w, h, { fit: 'cover', position: 'centre' }).png().toFile(path.join(dir, 'splash.png'));
    }
    console.log('Synced Android mipmap icons and splash drawables.');
  }

  // 5. Sync iOS AppIcon & Splash if ios/ exists
  const iosAssets = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets');
  const iosAppIcon = path.join(iosAssets, 'AppIcon.appiconset', 'AppIcon-512@2x.png');
  if (fs.existsSync(path.dirname(iosAppIcon))) {
    // iOS AppIcon must not contain alpha transparency
    await sharp(fullIcon1024).flatten({ background: '#0d1738' }).png().toFile(iosAppIcon);
    console.log('Synced iOS AppIcon-512@2x.png.');
  }
  const iosSplashDir = path.join(iosAssets, 'Splash.imageset');
  if (fs.existsSync(iosSplashDir)) {
    for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      const target = path.join(iosSplashDir, name);
      if (fs.existsSync(target)) {
        fs.writeFileSync(target, splashBuf);
      }
    }
    console.log('Synced iOS Splash.imageset.');
  }

  console.log('Generated resources/ and public/icons/ successfully.');
}

generateAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
