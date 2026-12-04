/**
 * v0.15 lobby props, glass-corridor impact feedback and the select-screen prop
 * discs. Presentation only: the throw clock, ThrowTarget, flight time and
 * gravity stay in `config/lobby-wheel.ts` / `config/menu.ts`; gameplay rules
 * stay in `unity-rules.json`. No prop changes a run.
 *
 * Every can lands at `NATIVE_MENU.throwTarget` (x 25.5, z 10.6), round the
 * corner of the passage that leads from the hall into the glass corridor
 * (NativeWideStraight glass starts at z 10.27). The target is 34 deg outside
 * the portrait lens and 19 deg outside the desktop lens, so the feedback is
 * staged where the passage opens into the hall: `anchor` sits in front of the
 * far wall at the passage mouth and projects to roughly (0.88, 0.28) NDC on a
 * 430x932 phone and (0.48, 0.53) on 1440x900, above the three actors' heads
 * in both (tools/kiro-probe-fx-anchor.mjs). On the phone the burst is cut by
 * the right edge on purpose: the blast peeks round the corner.
 */
export type PropElement = 'ice' | 'fire' | 'blast';

export const CHARACTER_ELEMENT: Record<string, PropElement> = {
  nannan: 'ice',
  lulu: 'fire',
  // 特特的哨兵母巢没有元素属性：落地只是一记纯爆炸。
  tete: 'blast',
};

export interface ElementPalette {
  /** Comic plate inks, light to dark (canvas textures). */
  core: string;
  light: string;
  mid: string;
  dark: string;
  /** Additive glow on held / flying props and their trails. */
  glow: number;
  /** Hall light spill when this element goes off in the passage (linear RGB). */
  spill: readonly [number, number, number];
}

export const ELEMENT_PALETTES: Record<PropElement, ElementPalette> = {
  ice: {
    core: '#f4feff',
    light: '#a6f1ff',
    mid: '#38c4ff',
    dark: '#1749d6',
    glow: 0x4fd6ff,
    spill: [0.26, 0.62, 1.0],
  },
  fire: {
    core: '#fff8c2',
    light: '#ffd43a',
    mid: '#ff8a17',
    dark: '#d9261a',
    glow: 0xff7417,
    spill: [1.0, 0.46, 0.14],
  },
  blast: {
    core: '#ffffff',
    light: '#fff07a',
    mid: '#ffbf1f',
    dark: '#ff5a1f',
    // Amber, not lime: a lime halo vanished against 特特's green suit (prop1).
    glow: 0xffc24a,
    spill: [1.0, 0.86, 0.42],
  },
};

/** EMP uses the authored explosion timing and silhouettes with blue ink and violet shadows. */
export const EMP_EXPLOSION_PALETTE: ElementPalette = {
  core: '#ecfaff',
  light: '#94d8ff',
  mid: '#397bff',
  dark: '#582cbe',
  glow: 0x518fff,
  spill: [0.21, 0.39, 1],
};

/**
 * Comic SFX words, alternated per element (the KN Bobohei subset picks them up).
 * Markup read by `comic-fx-textures.ts`: `\n` breaks a line, `[..]` is drawn
 * then pixelated into a TV censor mosaic, `{..}` is a smaller trailing run.
 * 2026-10-31 user copy: fire 「我的浮木**!!」 with the ** blurred by a mosaic
 * as a spoof bleep (the hidden glyphs are 哔哔), and 特特 「吼~~~!!」.
 */
export const ELEMENT_WORDS: Record<PropElement, readonly string[]> = {
  ice: ['咔嚓!', '冻住!'],
  fire: ['我的浮木\n[哔哔]!!'],
  blast: ['吼{～～～}!!'],
};

/** Every glyph the SFX plates draw, markup stripped (font preload + subset). */
export function sfxGlyphs(): string {
  return Object.values(ELEMENT_WORDS).flat().join('').replace(/[[\]{}\n]/g, '');
}

/**
 * 特特's corrosive goo: dark brown-purple splats left on the passage mouth by
 * every big blast, with drips and popping bubbles. Inks stay in the same
 * keyline + flat-band comic language as the bursts so the stain reads as
 * part of the page, not a foreign effect.
 */
export const CORROSION = {
  inks: {
    shadow: '#24131f',
    base: '#432437',
    mid: '#62384f',
    sheen: '#8c5f7c',
    glint: '#e6cddc',
  },
  /** Seconds after the blast: the goo lands once the burst has popped (fx4a: on top from 0.05 s it hid the blast). */
  splatAt: 0.12,
  dripAt: 0.3,
  hold: 2.0,
  fade: 0.6,
  /**
   * Main splat diameter in burst diameters, then a second, smaller core
   * splat, satellite drops, drips and bubbles. 2026-11-01 user: 再多一些污渍
   * (was one core, 4 satellites, 3 drips, 5 bubbles).
   */
  splatSize: 0.72,
  secondSplat: 0.5,
  satellites: 8,
  drips: 5,
  bubbles: 8,
  /**
   * Depth in front of the burst plate (burst diameters), drawn after the
   * burst, its ring and the puffs. 2026-11-01 user: 污渍不要被爆炸图层遮挡
   * (it used to sit 0.24 behind so the plate covered it first).
   */
  depth: -0.5,
  /** Share of 特特's small landings that fling a loose goo drop (was 0.45). */
  smallDrop: 0.7,
} as const;

export const LOBBY_FX = {
  /**
   * Narrow lens (phone): the passage mouth, in front of the far wall
   * (x 27.55) at the hall's right wall end; the passage itself is off-frame
   * there, so the burst is cut by the right edge. 2026-11-01 user (略微大一些，
   * 向右移一些): moved from (26.4, 2.85, 3.0) ≈ (0.88, 0.28) NDC on 430x932
   * to ≈ (0.93, 0.25).
   */
  anchor: { x: 26.5, y: 2.75, z: 3.2 },
  /**
   * Wide lens (desktop): the burst goes off *inside* the passage to the glass
   * corridor, `behind` m past the passage's near jamb along the line of
   * sight, `inset` m along the wall from the jamb edge, so the real wall
   * (depth-tested) hides about half of it (user: 受到墙角半遮掩，表现是在玻璃
   * 通道里炸开的). Jamb edge = the right wall's end at z 3.51, ray-probed at
   * x ≈ 23.68, NDC x ≈ 0.905 on 1440x900 (tools/kiro-probe-jamb.mjs; fx4a
   * aimed 0.35 m inside it and the wall only clipped the burst's rim; fx4b
   * at 0.02 still left ~60 % in view, the visible bevel sits ~0.01 NDC right
   * of the point and the old 0.88 blend start pulled it 0.015 NDC left).
   * Negative inset = past the edge along the wall (screen right), so the
   * burst centre lands on the visible edge. Blends to `anchor` as the jamb
   * leaves the frame (its NDC x from `wideFrom` to `wideTo`).
   */
  passage: { jamb: { x: 23.68, z: 3.51 }, inset: -0.1, height: 2.15, behind: 1.6, wideFrom: 0.95, wideTo: 1.15 },
  /** Light source for the spill: deeper in the passage, towards the corridor. */
  flashSource: { x: 26.6, y: 1.7, z: 6.5 },
  /** Debris leaves the passage towards the hall and the lens. */
  spill: { x: -0.32, y: 0.34, z: -1 },
  /**
   * The trio lands ~9.6 cans a second. Each landing is a small hit; at most
   * one big comic burst every `bigInterval` seconds, rotating ice → fire →
   * blast so the three elements read as three distinct beats.
   */
  bigInterval: 1.25,
  /**
   * Big burst plate diameter as `burstScreen` x min(width, burstBasis x
   * height): about 189 px on a 430x932 phone (centre near the right edge, so
   * roughly half of it peeks round the corner) and 182 px on 1440x900. fx1
   * ran 0.55 x min(w, h/2) (236 / 248 px) and the blast took a third of the
   * phone frame. 2026-11-01: ×1.22 (user: 略微大一些), about 231 / 222 px.
   */
  burstScreen: 0.56,
  burstBasis: 0.44,
  /** Small landing puffs are spaced at least this far apart (s); the light pulse still counts every can. */
  smallHitGap: 0.15,
  /** SFX word width in burst diameters, and how high its top may climb (fraction of the half-height above centre, keeps it under the HUD buttons). */
  wordWidth: 0.74,
  wordTop: 0.6,
  /** Slight lens shake on big bursts (degrees) and its decay time. DOM never shakes. */
  shakeDegrees: { ice: 0.26, fire: 0.22, blast: 0.4 } as Record<PropElement, number>,
  shakeSeconds: 0.34,
  /** Hall light spill strength: per landing pulse and per big burst. */
  flashSmall: 0.1,
  flashBig: 0.5,
  flashDecay: 6.5,
  /** Gaussian radius of the spill in screen heights, plus the room-wide wash. */
  flashRadius: 0.95,
  flashAmbient: 0.28,
} as const;

/**
 * Held / flying prop footprint. The native can is 0.149 m long
 * (MENU_THROW.size); fx1 ran 0.125 m and the props read as 4-5 CSS px specks
 * on a phone (tools/kiro-probe-prop-closeup.mjs), so they are cartoon-sized
 * now: about 1.3x the native can, still inside a 1.75 m actor's grip.
 */
export const PROP_STYLE = {
  /** Longest edge of every throw prop in metres. */
  size: 0.19,
  /** Bright centre and wider, dimmer outer bloom in metres. */
  haloSize: 0.49,
  auraSize: 0.86,
  haloPulse: 0.11,
  /** Comet trail: samples, spacing in seconds of flight, head width (m). */
  trailPoints: 12,
  trailStep: 0.016,
  trailWidth: 0.145,
} as const;

/**
 * Select-screen prop discs and their detail sheets. The equipment is also
 * used in the lobby performance, separate from the running mechanics.
 */
export interface CharacterProp {
  /** Model key: a GLB in public/assets/props or a procedural placeholder. */
  key: string;
  name: string;
  latin: string;
  /** Kind chip shown in the detail sheet. */
  kind: string;
  element: PropElement | null;
  placeholder: boolean;
  /** Starting angle for a long prop whose muzzle faces +Z at zero yaw. */
  previewAngle?: number;
  summary: string;
  details: readonly string[];
}

export const CHARACTER_PROPS: Record<string, readonly [CharacterProp, CharacterProp]> = {
  tete: [
    {
      key: 'tete-hive',
      name: '哨兵母巢',
      latin: 'SENTRY HIVE',
      kind: '收集道具',
      element: 'blast',
      placeholder: false,
      summary: '特特的专属收集道具',
      details: ['主动拍在脚边：触发 16 秒双倍时长 FEVER，并清除之后 5 次宝箱中的阻碍道具', '反制疾风：在疾风投出电刺后 2 秒内使用，抵消电刺并触发 5 秒 FEVER'],
    },
    {
      key: 'tete-spider',
      name: '寻猎蜘蛛',
      latin: 'HUNTER SPIDER',
      kind: '充能道具',
      element: null,
      placeholder: false,
      summary: '特特的专属充能道具',
      details: ['充能满 50 秒后可释放大招「寻猎蜘蛛」，向后吐网限制疾风移动 8 秒并减速 20% 持续 15 秒', '被动复活：本局释放过一次大招后，第一次被疾风抓到时自动现身困住疾风并复活'],
    },
  ],
  nannan: [
    {
      key: 'nannan-launcher',
      name: '寒霜发射器',
      latin: 'FROST LAUNCHER',
      kind: '充能道具',
      element: 'ice',
      placeholder: false,
      previewAngle: 1.12,
      summary: '氮氮的专属充能道具',
      details: ['充能满 50 秒后可释放大招「冷凝榴弹」，向后发射炮弹命中疾风', '冷冻疾风 6 秒，随后使其减速 50% 持续 10 秒'],
    },
    {
      key: 'nannan-dewar',
      name: '杜瓦冷罐',
      latin: 'DEWAR CANISTER',
      kind: '收集道具',
      element: 'ice',
      placeholder: false,
      summary: '氮氮的专属收集道具',
      details: ['主动向前抛出：冰封前方所有障碍道具 8 秒，期间可抵消疾风的电刺', '反制疾风：在疾风投出电刺后 2 秒内向后抛出，直接抵消电刺'],
    },
  ],
  lulu: [
    {
      key: 'lulu-launcher',
      name: '浮木发射器',
      latin: 'DRIFTWOOD LAUNCHER',
      kind: '充能道具',
      element: 'fire',
      placeholder: false,
      previewAngle: -1.12,
      summary: '鲁鲁的专属充能道具',
      details: ['充能满 50 秒后可释放大招「二连爆破」，向后发射高爆炮弹', '命中疾风后在 2 秒后二次爆炸，使其停止 2 秒并减速 50% 持续 10 秒'],
    },
    {
      key: 'lulu-incendiary',
      name: '燃烧弹',
      latin: 'INCENDIARY GRENADE',
      kind: '收集道具',
      element: 'fire',
      placeholder: false,
      summary: '鲁鲁的专属收集道具',
      details: ['主动向前抛出：清除前方障碍道具并获得双倍清场加分', '反制疾风：在疾风投出电刺后 2 秒内向后抛出，抵消电刺并在身后留下燃烧地带使疾风停止 3 秒'],
    },
  ],
};

/** Detail-sheet chip per element. 特特's blast has no attribute (user brief). */
export const ELEMENT_LABELS: Record<PropElement, string> = {
  ice: '寒冰',
  fire: '火焰',
  blast: '无属性',
};

export const BADGE_STYLE = {
  /**
   * Turntable fit, in ring diameters. The fit projects the model's vertices
   * over a full turn, so its widest pose spans `overhang` x the black ring
   * and pokes slightly past the ink edge (user brief: 可略微超出黑描边原框);
   * `lift` raises the framing so the overflow goes up, away from the name.
   * The model canvas is sized in CSS (1.5 x the disc ring, 1.4 x the sheet
   * ring) and measured at runtime, so these only need head-room there.
   */
  overhang: 1.18,
  lift: 0.07,
  sheetOverhang: 1.12,
  sheetLift: 0.04,
  /** Turntable speed (rad/s) — one slow turn every ~11 s. */
  spin: 0.56,
  /** Three-quarter start angle (rad) and the camera elevation above the turntable (deg). */
  startAngle: -0.62,
  elevation: 22,
  /** 2D silhouette stroke and the hard ink drop under it, in CSS px (a flat sticker outline, not a 3D hull). */
  stroke: 2.6,
  drop: { x: 0, y: 3.2 },
  /** Turntable redraw cap; the spin is slow enough that 30 fps reads smooth. */
  fps: 30,
} as const;
