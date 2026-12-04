import {
  CanvasTexture, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion,
  SRGBColorSpace, Vector3,
} from 'three';

const FONT = '"KN Bobohei", "ZCOOL KuaiLe", "Microsoft YaHei", sans-serif';
const INK = '#20141b';
const LOCAL_Z = new Vector3(0, 0, 1);
const EXTRUSION_SLICES = 4;

export async function preloadIntroCards(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.load(`400 300px ${FONT}`, '疾风露娜').catch(() => undefined);
  }
}

interface WorldCardAnchor {
  origin: Vector3;
  axisX: Vector3;
  axisY: Vector3;
  normal: Vector3;
}

interface Layout {
  offset: readonly [number, number, number];
  size: number;
  tilt: number;
}

interface NameSpec {
  text: string;
  paper: string;
  side: string;
  direction: number;
  wide: Layout;
  portrait: Layout;
}

const JIFENG: NameSpec = {
  text: '疾风', paper: '#ffdc79', side: '#623321', direction: 1,
  wide: { offset: [1.55, 0.39, -0.78], size: 1.10, tilt: -0.10 },
  portrait: { offset: [1.19, 0.45, -0.78], size: 0.78, tilt: -0.09 },
};
const LUNA: NameSpec = {
  text: '露娜', paper: '#fff1d9', side: '#722a39', direction: -1,
  wide: { offset: [-2.36, 0.27, -0.58], size: 1.24, tilt: 0.07 },
  portrait: { offset: [-1.96, 0.23, -0.58], size: 0.93, tilt: 0.07 },
};

function printGlyph(char: string, paper: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const g = canvas.getContext('2d')!;
  g.font = `400 278px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 13;
  g.strokeText(char, 192, 199);
  g.fillStyle = paper;
  g.fillText(char, 192, 199);
  // A patch of printed dots in the foot of each letter, clipped to its ink.
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(83,33,30,0.40)';
  for (let y = 220; y < 350; y += 9) {
    for (let x = (y % 2) * 4; x < 384; x += 9) {
      g.beginPath();
      g.arc(x, y, Math.min(2.2, (y - 210) / 45), 0, Math.PI * 2);
      g.fill();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

class IntroName {
  readonly root = new Group();
  private readonly letters: Group[] = [];
  private readonly geometry = new PlaneGeometry(1, 1);
  private readonly textures: CanvasTexture[] = [];
  private readonly materials: MeshBasicMaterial[] = [];
  private readonly basis = new Matrix4();
  private readonly tilt = new Quaternion();
  private layout: Layout;

  constructor(private readonly spec: NameSpec) {
    this.layout = spec.wide;
    this.root.name = `IntroCard_Text_${spec.text}`;
    this.root.visible = false;
    for (const char of spec.text) {
      const letter = new Group();
      const texture = printGlyph(char, spec.paper);
      this.textures.push(texture);
      const side = new MeshBasicMaterial({ map: texture, color: spec.side, alphaTest: 0.35, toneMapped: false, fog: false });
      const face = new MeshBasicMaterial({ map: texture, alphaTest: 0.2, toneMapped: false, fog: false });
      this.materials.push(side, face);
      for (let slice = 0; slice <= EXTRUSION_SLICES; slice++) {
        const depth = (EXTRUSION_SLICES - slice) / EXTRUSION_SLICES;
        const mesh = new Mesh(this.geometry, slice === EXTRUSION_SLICES ? face : side);
        mesh.position.set(0.045 * depth, -0.055 * depth, -0.12 * depth);
        letter.add(mesh);
      }
      this.letters.push(letter);
      this.root.add(letter);
    }
  }

  setAspect(aspect: number): void {
    this.layout = aspect < 1 ? this.spec.portrait : this.spec.wide;
  }

  updateWorld(anchor: WorldCardAnchor, age: number, exitAge: number, reduced: boolean): void {
    this.root.visible = age >= 0 && exitAge < 0;
    if (!this.root.visible) return;
    const { offset, size, tilt } = this.layout;
    const { origin, axisX, axisY, normal } = anchor;
    this.root.position.copy(origin).addScaledVector(axisX, offset[0])
      .addScaledVector(axisY, offset[1]).addScaledVector(normal, offset[2]);
    this.root.quaternion.setFromRotationMatrix(this.basis.makeBasis(axisX, axisY, normal))
      .multiply(this.tilt.setFromAxisAngle(LOCAL_Z, tilt));
    this.root.scale.setScalar(size);
    this.letters.forEach((letter, i) => {
      const t = age - (reduced ? 0 : i * 0.055);
      letter.visible = t >= 0;
      if (!letter.visible) return;
      // Start compact, overshoot once, then settle. Sample absolute shot time for seeks.
      const spring = reduced ? 0 : Math.exp(-11 * t) * Math.cos(20 * t);
      const progress = 1 - spring;
      letter.position.set((i - 0.5) * 0.82 - this.spec.direction * 0.29 * spring,
        i * 0.04 - 0.07 * spring, -0.20 * spring);
      letter.scale.set(0.28 + 0.72 * progress, 0.52 + 0.48 * progress, 1);
      letter.rotation.z = (i === 0 ? 0.035 : -0.025) - this.spec.direction * spring * 0.20;
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    this.geometry.dispose();
    for (const material of this.materials) material.dispose();
    for (const texture of this.textures) texture.dispose();
  }
}

export class IntroCards {
  readonly jifeng = new IntroName(JIFENG);
  readonly luna = new IntroName(LUNA);
  readonly roots = [this.jifeng.root, this.luna.root];

  layout(aspect: number): void {
    this.jifeng.setAspect(aspect);
    this.luna.setAspect(aspect);
  }

  hide(): void {
    for (const root of this.roots) root.visible = false;
  }

  dispose(): void {
    this.jifeng.dispose();
    this.luna.dispose();
  }
}
