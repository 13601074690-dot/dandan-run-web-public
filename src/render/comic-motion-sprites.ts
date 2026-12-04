import { CanvasTexture, SRGBColorSpace } from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')!];
}

function toTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function traceCloudPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lobes: ReadonlyArray<[number, number, number]>,
): void {
  ctx.beginPath();
  for (const [ox, oy, r] of lobes) {
    ctx.moveTo(cx + ox + r, cy + oy);
    ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
  }
}

/**
 * 轻巧克制的三渲二漫画云团（细黑描边 + 纯白主面 + 浅角色主题色月牙暗面）。
 */
function drawCelCloud(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  lobes: ReadonlyArray<[number, number, number]>,
  inkWidth: number,
  accent: string,
  withCurl = false,
): void {
  ctx.fillStyle = '#111018';
  for (const [ox, oy, r] of lobes) {
    ctx.beginPath();
    ctx.arc(cx + ox, cy + oy, r + inkWidth, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  traceCloudPath(ctx, cx, cy, lobes);
  ctx.fillStyle = '#fffdf6';
  ctx.fill();
  ctx.clip();

  ctx.fillStyle = accent;
  for (const [ox, oy, r] of lobes) {
    ctx.beginPath();
    ctx.arc(cx + ox + r * 0.24, cy + oy + r * 0.34, r * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fffdf6';
  for (const [ox, oy, r] of lobes) {
    ctx.beginPath();
    ctx.arc(cx + ox - r * 0.12, cy + oy - r * 0.14, r * 0.97, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (withCurl) {
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = Math.max(3, inkWidth * 0.56);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx - 8, cy + 4, 21, 0.4, 2.2);
    ctx.stroke();
  }
}

/**
 * 4 帧离散步进轻巧漫画烟团序列（192×192 × 4，细描边克制风格）。
 */
export function makeComicPuffFrames(accent: string): CanvasTexture[] {
  const frames: CanvasTexture[] = [];

  // Frame 0: 紧实圆润云团
  {
    const [c, ctx] = makeCanvas(192, 192);
    drawCelCloud(
      ctx,
      96,
      96,
      [
        [0, -14, 33],
        [-27, 6, 27],
        [27, 4, 29],
        [-12, 21, 25],
        [14, 19, 25],
      ],
      7.6,
      accent,
      false,
    );
    frames.push(toTexture(c));
  }

  // Frame 1: 舒展云团 + 轻手绘卷纹
  {
    const [c, ctx] = makeCanvas(192, 192);
    drawCelCloud(
      ctx,
      96,
      96,
      [
        [-6, -23, 32],
        [23, -17, 26],
        [-34, 4, 28],
        [36, 6, 28],
        [-17, 26, 26],
        [17, 26, 26],
      ],
      7.2,
      accent,
      true,
    );
    frames.push(toTexture(c));
  }

  // Frame 2: 破洞小烟圈 + 2 颗分离小烟珠
  {
    const [c, ctx] = makeCanvas(192, 192);
    drawCelCloud(
      ctx,
      96,
      96,
      [
        [-23, -27, 22],
        [17, -30, 20],
        [-40, 6, 20],
        [38, 10, 18],
        [-10, 36, 20],
      ],
      5.4,
      accent,
      false,
    );
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(98, 96, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#111018';
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(98, 96, 25, -2.4, 2.0);
    ctx.stroke();
    drawCelCloud(ctx, 150, 50, [[0, 0, 10]], 4.2, accent);
    drawCelCloud(ctx, 44, 148, [[0, 0, 9]], 4.0, accent);
    frames.push(toTexture(c));
  }

  // Frame 3: 4 颗极简小烟珠消散
  {
    const [c, ctx] = makeCanvas(192, 192);
    drawCelCloud(ctx, 54, 56, [[0, 0, 11]], 4.2, accent);
    drawCelCloud(ctx, 142, 64, [[0, 0, 9]], 3.8, accent);
    drawCelCloud(ctx, 130, 138, [[0, 0, 10]], 4.0, accent);
    drawCelCloud(ctx, 58, 132, [[0, 0, 8]], 3.6, accent);
    frames.push(toTexture(c));
  }

  return frames;
}

/**
 * 4 帧离散步进轻巧漫画烟圈（256×256 × 4，细描边贴地/踏空用）。
 */
export function makeSmokeRingFrames(accent: string): CanvasTexture[] {
  const frames: CanvasTexture[] = [];
  const c0 = 128;

  // Frame 0: 轻盈花瓣烟环
  {
    const [c, ctx] = makeCanvas(256, 256);
    const lobes: Array<[number, number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      lobes.push([Math.cos(a) * 58, Math.sin(a) * 58, i % 2 === 0 ? 19 : 15]);
    }
    drawCelCloud(ctx, c0, c0, lobes, 6.2, accent);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(c0, c0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c0, c0, 43, 0, Math.PI * 2);
    ctx.lineWidth = 4.8;
    ctx.strokeStyle = '#111018';
    ctx.stroke();
    frames.push(toTexture(c));
  }

  // Frame 1: 外扩烟环 + 细锐短刺
  {
    const [c, ctx] = makeCanvas(256, 256);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      ctx.save();
      ctx.translate(c0, c0);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(90, -3.5);
      ctx.lineTo(116, 0);
      ctx.lineTo(90, 3.5);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? accent : '#fffdf6';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#111018';
      ctx.stroke();
      ctx.restore();
    }
    const lobes: Array<[number, number, number]> = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      lobes.push([Math.cos(a) * 76, Math.sin(a) * 76, i % 2 === 0 ? 17 : 13]);
    }
    drawCelCloud(ctx, c0, c0, lobes, 5.6, accent);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(c0, c0, 61, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.arc(c0, c0, 62, 0, Math.PI * 2);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#111018';
    ctx.stroke();
    frames.push(toTexture(c));
  }

  // Frame 2: 4 段细巧断开弧形烟云
  {
    const [c, ctx] = makeCanvas(256, 256);
    for (let s = 0; s < 4; s++) {
      const base = (s / 4) * Math.PI * 2 + 0.15;
      const lobes: Array<[number, number, number]> = [
        [Math.cos(base) * 86, Math.sin(base) * 86, 13],
        [Math.cos(base + 0.28) * 88, Math.sin(base + 0.28) * 88, 14],
        [Math.cos(base + 0.56) * 86, Math.sin(base + 0.56) * 86, 11],
      ];
      drawCelCloud(ctx, c0, c0, lobes, 4.8, accent);
    }
    frames.push(toTexture(c));
  }

  // Frame 3: 外圈 6 颗极小烟珠收尾
  {
    const [c, ctx] = makeCanvas(256, 256);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const r = i % 2 === 0 ? 96 : 88;
      drawCelCloud(ctx, c0 + Math.cos(a) * r, c0 + Math.sin(a) * r, [[0, 0, i % 2 === 0 ? 9 : 7]], 3.8, accent);
    }
    frames.push(toTexture(c));
  }

  return frames;
}

/**
 * 3 帧离散步进弓形微弧漫画侧方速度线（256×80 × 3）：
 * 以粗实黑墨描边为视觉主导，内嵌细锐角色主题色芯线，
 * 带有顺风甩尾的轻微弓形弧度，尖锋朝右（+X），翻转完美适配左/右背风侧。
 */
export function makeSideSpeedLineFrames(accent: string): CanvasTexture[] {
  const frames: CanvasTexture[] = [];

  // Frame 0: 黑墨描边为主导的弓形破风弧针 + 细锐角色主题色芯
  {
    const [c, ctx] = makeCanvas(256, 80);
    ctx.beginPath();
    ctx.moveTo(12, 56);
    ctx.quadraticCurveTo(128, 22, 244, 34);
    ctx.quadraticCurveTo(132, 34, 12, 56);
    ctx.closePath();
    ctx.fillStyle = '#111018';
    ctx.fill();
    ctx.lineWidth = 11.5;
    ctx.strokeStyle = '#111018';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 内部细锐角色主题色芯线（占比克制，突出黑墨外框主导感）
    ctx.beginPath();
    ctx.moveTo(46, 46);
    ctx.quadraticCurveTo(138, 27, 222, 34);
    ctx.quadraticCurveTo(140, 32, 46, 46);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();

    // 尖锋前段点缀极细纯白高光丝
    ctx.beginPath();
    ctx.moveTo(120, 33);
    ctx.quadraticCurveTo(168, 29, 206, 33);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#fffdf6';
    ctx.lineCap = 'round';
    ctx.stroke();
    frames.push(toTexture(c));
  }

  // Frame 1: 黑墨主导的断点双节微弧线
  {
    const [c, ctx] = makeCanvas(256, 80);
    // 前段主弧锋
    ctx.beginPath();
    ctx.moveTo(92, 38);
    ctx.quadraticCurveTo(170, 26, 246, 34);
    ctx.quadraticCurveTo(172, 35, 92, 38);
    ctx.closePath();
    ctx.fillStyle = '#111018';
    ctx.fill();
    ctx.lineWidth = 10.5;
    ctx.strokeStyle = '#111018';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(116, 35);
    ctx.quadraticCurveTo(174, 29, 228, 34);
    ctx.quadraticCurveTo(174, 33, 116, 35);
    ctx.closePath();
    ctx.fillStyle = accent;
    ctx.fill();

    // 后段顺弧断尾
    ctx.beginPath();
    ctx.moveTo(16, 58);
    ctx.quadraticCurveTo(46, 45, 74, 43);
    ctx.quadraticCurveTo(48, 51, 16, 58);
    ctx.closePath();
    ctx.fillStyle = '#111018';
    ctx.fill();
    ctx.lineWidth = 8.8;
    ctx.strokeStyle = '#111018';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(28, 53);
    ctx.quadraticCurveTo(48, 46, 66, 44);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = accent;
    ctx.lineCap = 'round';
    ctx.stroke();
    frames.push(toTexture(c));
  }

  // Frame 2: 黑墨主导的顺弧碎散尾丝收尾
  {
    const [c, ctx] = makeCanvas(256, 80);
    const segs: ReadonlyArray<[number, number, number, number, number, number]> = [
      [144, 36, 194, 31, 240, 34],
      [76, 46, 102, 39, 126, 39],
      [24, 58, 40, 51, 56, 49],
    ];
    for (const [x0, y0, cx, cy, x1, y1] of segs) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy - 3.5, x1, y1);
      ctx.quadraticCurveTo(cx, cy + 3.5, x0, y0);
      ctx.closePath();
      ctx.fillStyle = '#111018';
      ctx.fill();
      ctx.lineWidth = 8.2;
      ctx.strokeStyle = '#111018';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x0 + 6, y0 - 1);
      ctx.quadraticCurveTo(cx, cy, x1 - 6, y1);
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = accent;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    frames.push(toTexture(c));
  }

  return frames;
}

/**
 * 3 帧背风侧热湍流空气波纹（96×192 × 3）：
 * 贴合角色热浪扰动的身体外沿，呈轻盈竖向漫画热气涟漪线，桥接模型热湍流与侧方速度线。
 */
export function makeHeatWispFrames(accent: string): CanvasTexture[] {
  const frames: CanvasTexture[] = [];
  const phases = [0, 1.9, 3.8];

  for (let f = 0; f < 3; f++) {
    const [c, ctx] = makeCanvas(96, 192);
    const phase = phases[f];
    const alpha = f === 2 ? 0.68 : 0.92;
    const drawWave = (baseX: number, amp: number, yStart: number, yEnd: number, col: string, w: number) => {
      ctx.beginPath();
      for (let y = yStart; y <= yEnd; y += 6) {
        const t = (y - yStart) / Math.max(1, yEnd - yStart);
        const env = Math.sin(t * Math.PI);
        const x = baseX + Math.sin(t * Math.PI * 3.2 + phase) * amp * env;
        if (y === yStart) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = w + 5.2;
      ctx.strokeStyle = `rgba(17, 16, 24, ${alpha * 0.88})`;
      ctx.stroke();
      ctx.lineWidth = w;
      ctx.strokeStyle = col;
      ctx.globalAlpha = alpha;
      ctx.stroke();
      ctx.globalAlpha = 1;
    };

    drawWave(38, 11, 20, 170, '#fffdf6', 5.2);
    drawWave(60, 9, 38, 154, accent, 4.2);
    frames.push(toTexture(c));
  }

  return frames;
}
