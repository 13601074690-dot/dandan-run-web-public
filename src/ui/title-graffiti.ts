/**
 * Layered screen-print graffiti for the two wordmarks (attract cover + lobby).
 *
 * The field is deliberately NOT viewport-sized. It is a single SVG that fills
 * its `.title-graffiti` wrapper, and that wrapper is sized from the wordmark's
 * own box (width: 128% of the lockup). Change the type size and the graffiti
 * scales with it; rotate the phone and the art can never flood a desktop
 * window the way a `120vw` splat field did.
 *
 * Nine print passes, back to front: rough-ink slab, orbit ring, two ink
 * splats, halftone dust, ribbon underline, spark field, tape sticker and
 * registration marks. Each pass owns a CSS entrance class so the whole field
 * can slam, pop and wipe in while the four glyphs pop left-to-right.
 *
 * Colour tokens come from the page: the cover uses brand inks, the lobby uses
 * the selected character's body/accent pair.
 */
const SPLAT_A =
  'M172.4 110.0 Q172.4 110.0 182.6 115.9 Q192.8 121.7 188.3 126.6 Q183.8 131.4 179.8 135.6 Q175.8 139.8 172.0 143.5 Q168.1 147.2 165.4 151.6 Q162.6 155.9 160.9 162.0 Q159.2 168.0 154.1 170.7 Q149.0 173.4 141.7 171.0 Q134.4 168.5 129.4 168.8 Q124.4 169.1 120.1 176.4 Q115.9 183.8 110.2 181.1 Q104.5 178.4 99.1 177.9 Q93.6 177.5 89.4 173.4 Q85.3 169.2 79.3 169.5 Q73.3 169.7 70.5 164.8 Q67.7 159.8 58.2 161.7 Q48.6 163.5 51.8 154.4 Q54.9 145.3 43.4 145.3 Q31.9 145.3 40.3 136.6 Q48.7 127.8 47.5 123.4 Q46.3 119.0 44.3 114.5 Q42.4 110.0 39.8 104.8 Q37.2 99.7 36.0 93.9 Q34.8 88.2 35.5 82.4 Q36.1 76.6 42.6 73.7 Q49.0 70.9 51.9 66.4 Q54.7 61.8 58.4 57.7 Q62.1 53.6 65.2 47.8 Q68.3 42.1 75.4 43.0 Q82.4 44.0 84.5 28.6 Q86.5 13.2 95.9 32.7 Q105.4 52.1 110.1 50.6 Q114.9 49.1 120.1 47.9 Q125.4 46.6 130.6 47.3 Q135.9 48.1 138.3 54.1 Q140.7 60.1 150.1 55.9 Q159.5 51.7 160.2 58.6 Q160.9 65.6 164.7 69.0 Q168.5 72.5 171.6 76.6 Q174.7 80.7 182.0 83.9 Q189.3 87.0 187.9 93.1 Q186.4 99.2 179.4 104.6 Z';

const SPLAT_B =
  'M169.8 110.0 Q169.8 110.0 174.4 114.9 Q179.0 119.8 174.5 123.6 Q170.0 127.4 168.4 131.6 Q166.9 135.8 163.6 139.0 Q160.2 142.2 159.8 147.6 Q159.3 153.0 166.9 169.5 Q174.5 186.0 156.3 170.9 Q138.2 155.9 137.1 164.2 Q136.1 172.5 129.8 169.1 Q123.5 165.6 118.9 165.0 Q114.3 164.4 109.3 173.5 Q104.2 182.6 97.2 187.1 Q90.2 191.6 86.9 182.4 Q83.6 173.2 82.5 164.9 Q81.3 156.7 75.1 157.6 Q68.9 158.5 63.7 156.7 Q58.5 155.0 52.2 153.0 Q46.0 151.0 40.9 147.3 Q35.8 143.6 43.7 135.3 Q51.6 126.9 51.0 122.7 Q50.4 118.4 43.7 114.2 Q36.9 110.0 44.0 105.8 Q51.1 101.7 46.3 95.9 Q41.6 90.2 40.7 84.2 Q39.8 78.2 43.3 73.8 Q46.7 69.4 51.7 66.5 Q56.7 63.5 59.8 59.0 Q62.9 54.5 67.5 51.4 Q72.1 48.2 78.2 48.4 Q84.4 48.7 86.6 35.5 Q88.7 22.4 97.1 37.7 Q105.5 53.0 110.1 52.0 Q114.7 51.1 119.8 49.7 Q125.0 48.3 131.3 46.1 Q137.6 43.9 143.0 45.7 Q148.4 47.5 158.4 44.4 Q168.4 41.2 162.3 55.5 Q156.2 69.7 164.4 69.8 Q172.6 69.9 168.6 77.6 Q164.6 85.3 168.2 88.7 Q171.8 92.1 177.2 95.9 Q182.7 99.7 176.3 104.9 Z';

/** Torn banner: uneven cut edges, no straight card corners. */
const SLAB =
  'M56 132 C96 112 124 118 164 104 C214 87 254 116 300 108 C348 99 388 112 432 104 C480 96 532 108 584 92 C594 118 590 144 596 166 C601 187 588 204 592 224 C556 238 512 232 470 242 C420 254 374 238 326 244 C278 250 232 240 186 248 C140 256 94 242 50 236 C46 206 52 176 56 132 Z';

const STAR =
  'M0 -20 C2.4 -7 4.6 -4.6 18 0 C4.6 4.6 2.4 7 0 20 C-2.4 7 -4.6 4.6 -18 0 C-4.6 -4.6 -2.4 -7 0 -20 Z';

const STAR_FIVE =
  'M0 -11 L3.2 -3.6 L11 -3.2 L5 1.8 L6.8 10 L0 5.4 L-6.8 10 L-5 1.8 L-11 -3.2 L-3.2 -3.6 Z';

/** 2D comic explosion: a hand-cut 8-point burst with uneven rays. */
const BURST =
  'M0 -60 L10 -22 L43 -43 L29 -10 L61 -5 L31 11 L47 45 L15 29 L3 61 L-9 29 L-41 45 L-27 13 L-61 2 L-29 -12 L-44 -44 L-11 -26 Z';

/** Short action ticks around a burst; each one gets its own flicker delay. */
const BURST_TICKS = [
  'M-78 -18 L-64 -12',
  'M-72 34 L-58 24',
  'M64 -30 L52 -22',
  'M70 30 L56 22',
];

export function titleGraffiti(prefix: string): string {
  return `<svg class="tg-svg" viewBox="0 0 640 340" fill="none" aria-hidden="true" focusable="false">
  <defs>
    <path id="${prefix}-splat-a" d="${SPLAT_A}"/>
    <path id="${prefix}-splat-b" d="${SPLAT_B}"/>
    <pattern id="${prefix}-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
      <path d="M0 0h12" style="stroke:var(--tg-ink)" stroke-width="2.4" opacity="0.4"/>
    </pattern>
    <filter id="${prefix}-rough" filterUnits="userSpaceOnUse" x="-24" y="-24" width="688" height="392">
      <feTurbulence type="fractalNoise" baseFrequency="0.016 0.05" numOctaves="2" seed="11" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs>

  <!-- 0 · comic bursts and paint spray: the loudest layer, behind everything.
       Each burst owns a positioned slot so its CSS entrance can scale around
       its own centre instead of the SVG origin. -->
  <g transform="translate(64 292) rotate(-13)">
    <g class="tg-burst tg-burst-a" style="--d:0.02s">
      <path d="${BURST}" transform="scale(0.94)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="7" stroke-linejoin="round"/>
      <path class="tg-burst-core" d="${BURST}" transform="scale(0.62)" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="6" stroke-linejoin="round"/>
      <path d="${BURST}" transform="scale(0.32)" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="5" stroke-linejoin="round"/>
      ${BURST_TICKS.map((d, i) => `<path class="tg-burst-ray" style="--d:${(0.5 + i * 0.08).toFixed(2)}s;stroke:var(--tg-paper);stroke-width:4" d="${d}" stroke-linecap="round"/>`).join('')}
    </g>
  </g>

  <g transform="translate(590 196) rotate(15) scale(0.82)">
    <g class="tg-burst tg-burst-b" style="--d:0.09s">
      <path d="${BURST}" transform="scale(0.92)" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="7" stroke-linejoin="round"/>
      <path class="tg-burst-core" d="${BURST}" transform="scale(0.58)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="6" stroke-linejoin="round"/>
      <path d="${BURST}" transform="scale(0.3)" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="5" stroke-linejoin="round"/>
      ${BURST_TICKS.map((d, i) => `<path class="tg-burst-ray" style="--d:${(0.66 + i * 0.07).toFixed(2)}s;stroke:var(--tg-paper);stroke-width:4" d="${d}" stroke-linecap="round"/>`).join('')}
    </g>
  </g>

  <g transform="translate(330 40) rotate(9) scale(0.56)">
    <g class="tg-burst tg-burst-c" style="--d:0.16s">
      <path d="${BURST}" transform="scale(0.9)" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="8" stroke-linejoin="round"/>
      <path class="tg-burst-core" d="${BURST}" transform="scale(0.56)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="7" stroke-linejoin="round"/>
    </g>
  </g>

  <g transform="translate(614 286) rotate(-18) scale(0.5)">
    <g class="tg-burst tg-burst-d" style="--d:0.22s">
      <path d="${BURST}" transform="scale(0.92)" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="8" stroke-linejoin="round"/>
      <path class="tg-burst-core" d="${BURST}" transform="scale(0.58)" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="7" stroke-linejoin="round"/>
      <path d="${BURST}" transform="scale(0.28)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="5" stroke-linejoin="round"/>
      ${BURST_TICKS.map((d, i) => `<path class="tg-burst-ray" style="--d:${(0.8 + i * 0.06).toFixed(2)}s;stroke:var(--tg-paper);stroke-width:4" d="${d}" stroke-linecap="round"/>`).join('')}
    </g>
  </g>

  <!-- 0b · airbrush overspray: loose droplets keep the field from reading flat -->
  <g class="tg-spray">
    <circle class="tg-mist" cx="30" cy="150" r="4.2" style="--d:0.10s;fill:var(--tg-ink)"/>
    <circle class="tg-mist" cx="16" cy="184" r="2.8" style="--d:0.18s;fill:var(--tg-accent)"/>
    <circle class="tg-mist" cx="42" cy="212" r="3.4" style="--d:0.24s;fill:var(--tg-plate)"/>
    <circle class="tg-mist" cx="20" cy="264" r="3.6" style="--d:0.14s;fill:var(--tg-paper)"/>
    <circle class="tg-mist" cx="104" cy="296" r="4.6" style="--d:0.20s;fill:var(--tg-plate)"/>
    <circle class="tg-mist" cx="124" cy="278" r="2.6" style="--d:0.28s;fill:var(--tg-ink)"/>
    <circle class="tg-mist" cx="52" cy="316" r="3.2" style="--d:0.26s;fill:var(--tg-accent)"/>
    <circle class="tg-mist" cx="618" cy="92" r="4.4" style="--d:0.16s;fill:var(--tg-accent)"/>
    <circle class="tg-mist" cx="632" cy="120" r="2.8" style="--d:0.24s;fill:var(--tg-paper)"/>
    <circle class="tg-mist" cx="626" cy="238" r="3.6" style="--d:0.30s;fill:var(--tg-plate)"/>
    <circle class="tg-mist" cx="606" cy="254" r="2.4" style="--d:0.34s;fill:var(--tg-ink)"/>
    <circle class="tg-mist" cx="380" cy="24" r="3.4" style="--d:0.22s;fill:var(--tg-paper)"/>
    <circle class="tg-mist" cx="396" cy="52" r="2.6" style="--d:0.30s;fill:var(--tg-accent)"/>
    <circle class="tg-mist" cx="284" cy="18" r="2.8" style="--d:0.28s;fill:var(--tg-ink)"/>
    <path class="tg-mist" d="M40 138 l15 11" style="--d:0.20s;stroke:var(--tg-accent);stroke-width:4;stroke-linecap:round"/>
    <path class="tg-mist" d="M620 84 l-15 12" style="--d:0.26s;stroke:var(--tg-paper);stroke-width:3.4;stroke-linecap:round"/>
    <path class="tg-mist" d="M52 288 l16 4" style="--d:0.32s;stroke:var(--tg-plate);stroke-width:3.4;stroke-linecap:round"/>
  </g>

  <!-- 1 · torn ink slab, cream paper backing, coral mis-registration, glint -->
  <g class="tg-slab">
    <path d="${SLAB}" transform="translate(-7 -9)" filter="url(#${prefix}-rough)" style="fill:var(--tg-paper)" opacity="0.92"/>
    <path d="${SLAB}" transform="translate(10 13)" style="fill:var(--tg-accent)" opacity="0.92"/>
    <path d="${SLAB}" filter="url(#${prefix}-rough)" style="fill:var(--tg-slab);stroke:var(--tg-ink)" stroke-width="11" stroke-linejoin="round" paint-order="stroke"/>
    <path d="M88 145 C162 120 226 133 300 123 C372 113 436 126 512 108" style="stroke:var(--tg-paper)" stroke-width="4.5" stroke-linecap="round" opacity="0.32"/>
    <path d="M118 222 C196 206 268 218 348 206 C420 195 486 205 548 190" style="stroke:var(--tg-plate)" stroke-width="13" stroke-linecap="round" opacity="0.55"/>
  </g>

  <!-- 2 · orbit ring + star, the INKWAVE weapon-mount echo -->
  <g transform="translate(518 128) rotate(-11)">
    <g class="tg-ring">
      <circle r="54" style="stroke:var(--tg-ink)" stroke-width="9"/>
      <circle r="41" style="stroke:var(--tg-plate)" stroke-width="7" stroke-dasharray="10 13" stroke-linecap="round"/>
      <circle r="54" style="stroke:var(--tg-paper)" stroke-width="2.5" stroke-dasharray="2 16" opacity="0.8"/>
      <path d="${STAR}" transform="scale(1.15)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="3.4" stroke-linejoin="round"/>
      <circle cx="-63" cy="22" r="5.5" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="3"/>
      <circle cx="51" cy="38" r="6.5" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.2"/>
    </g>
  </g>

  <!-- 3 · accent hatch strokes behind the left splat -->
  <g class="tg-wash">
    <path d="M54 104 L88 88 M60 118 L98 100 M66 132 L104 114" style="stroke:var(--tg-accent)" stroke-width="7" stroke-linecap="round" opacity="0.9"/>
  </g>

  <!-- 4 · splats: body + accent, each with clean ink offset -->
  <g transform="translate(74 54) rotate(-12) scale(1.32)">
    <g class="tg-splat-a">
      <use href="#${prefix}-splat-a" transform="translate(6 7)" style="fill:var(--tg-ink)" opacity="0.35"/>
      <use href="#${prefix}-splat-a" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="4.2" stroke-linejoin="round" paint-order="stroke"/>
      <circle cx="70.8" cy="21.7" r="8.3" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.4"/>
      <circle cx="172.2" cy="178.1" r="10.9" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.4"/>
      <circle cx="208" cy="61.5" r="9.1" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.4"/>
      <path d="${STAR}" transform="translate(36 66) scale(0.55)" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="5"/>
    </g>
  </g>

  <g transform="translate(398 44) rotate(22) scale(1.28)">
    <g class="tg-splat-b">
      <use href="#${prefix}-splat-b" transform="translate(6 7)" style="fill:var(--tg-ink)" opacity="0.35"/>
      <use href="#${prefix}-splat-b" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="4.2" stroke-linejoin="round" paint-order="stroke"/>
      <circle cx="166.7" cy="193.5" r="10.7" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="3.4"/>
      <circle cx="123.6" cy="32.7" r="8.3" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="3.4"/>
    </g>
  </g>

  <!-- 5 · ribbon underline: ink bed, plate face, coral counter-stroke -->
  <g class="tg-swash">
    <path d="M84 268 C180 238 252 254 328 246 C410 237 480 250 566 226" style="stroke:var(--tg-ink)" stroke-width="26" stroke-linecap="round" pathLength="1"/>
    <path d="M84 268 C180 238 252 254 328 246 C410 237 480 250 566 226" class="tg-swash-face" style="stroke:var(--tg-plate)" stroke-width="13" stroke-linecap="round" pathLength="1"/>
    <path d="M96 294 C158 284 210 290 264 280" style="stroke:var(--tg-accent)" stroke-width="9" stroke-linecap="round"/>
  </g>

  <!-- 5b · wet paint runs off the torn slab edge; they grow, then hang -->
  <g class="tg-drips">
    <path class="tg-drip" style="--d:0.30s;fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.2" stroke-linejoin="round" d="M214 236 c1 16 -4 27 -1 40 c2 9 11 7 10 -2 c-1 -13 -6 -25 -5 -38 Z"/>
    <path class="tg-drip" style="--d:0.34s;fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="3.2" stroke-linejoin="round" d="M356 240 c1 20 -4 34 -1 49 c2 10 11 8 10 -2 c-1 -16 -6 -31 -5 -47 Z"/>
    <path class="tg-drip" style="--d:0.32s;fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3" stroke-linejoin="round" d="M464 230 c0 13 -3 21 -1 31 c2 7 9 6 8 -1 c-1 -10 -4 -19 -3 -30 Z"/>
    <path class="tg-drip" style="--d:0.36s;fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="2.8" stroke-linejoin="round" d="M532 216 c0 11 -2 17 -1 25 c1 6 8 5 7 -1 c0 -8 -3 -15 -2 -24 Z"/>
    <path class="tg-drip-dot" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="2.6" d="M382 324 c3 0 5 3 4 6 c-1 4 -8 4 -8 0 c0 -3 1 -6 4 -6 Z"/>
  </g>

  <!-- 6 · spark field -->
  <g class="tg-sparks">
    <g transform="translate(118 72) scale(0.85)"><path d="${STAR}" class="tg-spark" style="--d:0.30s;fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="4" stroke-linejoin="round"/></g>
    <g transform="translate(572 62) scale(0.62)"><path d="${STAR}" class="tg-spark" style="--d:0.38s;fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="5" stroke-linejoin="round"/></g>
    <g transform="translate(306 302) scale(0.5)"><path d="${STAR}" class="tg-spark" style="--d:0.46s;fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="6" stroke-linejoin="round"/></g>
  </g>

  <!-- 7 · tape sticker + stamp: print props, never another headline -->
  <g transform="translate(84 86) rotate(-8)">
    <g class="tg-sticker">
      <rect width="126" height="33" rx="2" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="4.5"/>
      <rect width="33" height="33" style="fill:var(--tg-accent)" opacity="0.9"/>
      <text x="10" y="22" style="fill:var(--tg-ink);font:800 15px var(--font-copy);letter-spacing:.1em">B2</text>
      <text x="45" y="22" style="fill:var(--tg-ink);font:800 14px var(--font-copy);letter-spacing:.08em">INK CREW</text>
      <path d="M0 -5 L8 3 M0 3 L8 -5" style="stroke:var(--tg-paper)" stroke-width="2.4" opacity="0.7"/>
    </g>
  </g>

  <g transform="translate(534 276) rotate(10)">
    <g class="tg-sticker tg-stamp">
      <circle r="30" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="4.5"/>
      <circle r="22" style="stroke:var(--tg-ink)" stroke-width="2" stroke-dasharray="3 5"/>
      <path d="${STAR_FIVE}" transform="translate(0 -6) scale(0.72)" style="fill:var(--tg-accent);stroke:var(--tg-ink)" stroke-width="2.6" stroke-linejoin="round"/>
      <text x="0" y="18" text-anchor="middle" style="fill:var(--tg-ink);font:800 8px var(--font-copy);letter-spacing:.16em">RUN CLUB</text>
    </g>
  </g>

  <!-- 8 · registration marks, dotted arc -->
  <g class="tg-details">
    <path d="M72 246 h18 M81 237 v18" style="stroke:var(--tg-paper)" stroke-width="3" opacity="0.75"/>
    <path d="M66 304 Q142 324 222 310" style="stroke:var(--tg-ink)" stroke-width="3" stroke-dasharray="3 9" stroke-linecap="round" opacity="0.65"/>
    <path d="M296 84 l10 -10 M306 84 l-10 -10" style="stroke:var(--tg-paper)" stroke-width="2.4" opacity="0.7"/>
  </g>

  <!-- 9 · mascot lap: a solid-ink Nannan silhouette runs a short floating
       track in the top-right corner. Purely decorative; the 640x340 field
       keeps it locked to the wordmark, so it never becomes a viewport decal. -->
  <g transform="translate(520 42) scale(0.66)">
    <g class="tg-runner">
      <g class="tg-runner-track">
        <path class="tg-track-ink" d="M-70 0 H70" pathLength="1" style="stroke:var(--tg-ink)" stroke-width="10" stroke-linecap="round"/>
        <path class="tg-track-face" d="M-66 0 H66" style="stroke:var(--tg-plate)" stroke-width="5" stroke-linecap="round"/>
        <path class="tg-track-dash" d="M-66 0 H66" style="stroke:var(--tg-ink)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="8 16"/>
        <path class="tg-track-ticks" d="M-58 11 l8 7 M-26 11 l8 7 M6 11 l8 7 M38 11 l8 7" style="stroke:var(--tg-plate)" stroke-width="3.2" stroke-linecap="round"/>
      </g>
      <g class="tg-runner-speed">
        <path d="M-66 -34 h15" style="stroke:var(--tg-paper);stroke-width:3.4;stroke-linecap:round"/>
        <path d="M-72 -21 h9" style="stroke:var(--tg-accent);stroke-width:3.4;stroke-linecap:round"/>
        <path d="M-58 -8 h12" style="stroke:var(--tg-paper);stroke-width:3;stroke-linecap:round"/>
      </g>
      <g class="tg-runner-dust">
        <circle cx="-46" cy="-4" r="4.8" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="2.6"/>
        <circle cx="-58" cy="-9" r="3.2" style="fill:var(--tg-paper);stroke:var(--tg-ink)" stroke-width="2.4"/>
        <circle cx="-34" cy="-10" r="2.8" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="2.2"/>
      </g>
      <g class="tg-runner-body">
        <path class="tg-run-scarf" d="M-2 -37 C-11 -41 -17 -35 -24 -38 C-20 -33 -12 -32 -4 -33 Z" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3" stroke-linejoin="round"/>
        <g class="tg-run-frame tg-run-a">
          <path d="M-1 -12 C-8 -8 -14 -6 -21 -3 L-23 1 M4 -12 C9 -8 12 -4 17 -1 L18 2 M0 -28 C-7 -24 -11 -18 -15 -12 M6 -28 C13 -24 17 -19 20 -13" style="stroke:var(--tg-ink);stroke-width:8.4;stroke-linecap:round;fill:none"/>
          <path d="M-1 -12 C-8 -8 -14 -6 -21 -3 L-23 1 M4 -12 C9 -8 12 -4 17 -1 L18 2 M0 -28 C-7 -24 -11 -18 -15 -12 M6 -28 C13 -24 17 -19 20 -13" style="stroke:var(--tg-plate);stroke-width:3.6;stroke-linecap:round;fill:none"/>
        </g>
        <g class="tg-run-frame tg-run-b">
          <path d="M-1 -12 C4 -9 8 -6 12 -3 L13 1 M4 -12 C-4 -10 -11 -8 -18 -7 L-21 -4 M0 -28 C6 -24 10 -20 15 -15 M6 -28 C-1 -24 -7 -21 -11 -16" style="stroke:var(--tg-ink);stroke-width:8.4;stroke-linecap:round;fill:none"/>
          <path d="M-1 -12 C4 -9 8 -6 12 -3 L13 1 M4 -12 C-4 -10 -11 -8 -18 -7 L-21 -4 M0 -28 C6 -24 10 -20 15 -15 M6 -28 C-1 -24 -7 -21 -11 -16" style="stroke:var(--tg-plate);stroke-width:3.6;stroke-linecap:round;fill:none"/>
        </g>
        <path class="tg-run-torso" d="M-6 -33 C-12 -27 -12 -17 -7 -11 L13 -11 C16 -18 14 -28 7 -33 Z" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.4" stroke-linejoin="round"/>
        <circle class="tg-run-head" cx="8" cy="-44" r="10.6" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="3.4"/>
        <path d="M6 -54 C6 -60 10 -63 16 -63 C15 -57 12 -54 6 -54 Z" style="fill:var(--tg-plate);stroke:var(--tg-ink)" stroke-width="2.8" stroke-linejoin="round"/>
        <circle cx="12.4" cy="-45.4" r="1.9" style="fill:var(--tg-ink)"/>
        <path d="M11 -41 q3 2.4 6 .4" style="stroke:var(--tg-ink);stroke-width:1.8;stroke-linecap:round;fill:none"/>
      </g>
    </g>
  </g>
</svg>`;
}
