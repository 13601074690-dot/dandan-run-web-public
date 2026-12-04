import type { MascotPalette } from '../render/runner-visual';

export interface CharacterSkill {
  id: 'doubleJump' | 'roll';
  name: string;
  detail: string;
  icon: string;
}

export interface CharacterAttributes {
  /** Presentation-only dossier values; gameplay rules stay in unity-rules.json. */
  jump: number;
  roll: number;
  speed: number;
  nerve: number;
}

export interface CharacterDefinition {
  id: string;
  name: string;
  latin: string;
  tagline: string;
  quip: string;
  asset: string;
  /** Restored native main-menu model/action set (2026-10-26 rollback). */
  menuAsset: string;
  palette: MascotPalette;
  skills: CharacterSkill[];
  attributes: CharacterAttributes;
  prop: number;
}

const MOVE_SKILLS: CharacterSkill[] = [
  {
    id: 'doubleJump',
    name: '二段跳',
    detail: '腾空后再次上滑，越过叠箱与货架。',
    icon: 'jump',
  },
  {
    id: 'roll',
    name: '贴地翻滚',
    detail: '下滑蜷身冲刺，从低矮障碍下方穿过。',
    icon: 'roll',
  },
];

// 原 Main 工程的三人组：氮氮 / 鲁鲁 / 特特。
// 动作、碰撞和计分规则保持原工程一致，仅以 Three.js 呈现。
export const CHARACTERS: CharacterDefinition[] = [
  {
    id: 'nannan',
    name: '氮氮',
    latin: 'DANDAN',
    tagline: '检测到总裁保险任务被接取',
    quip: '冻...冻住！',
    asset: './assets/characters/nannan.glb',
    menuAsset: './assets/characters/nannan-menu.glb',
    palette: {
      body: 0x1d5bff,
      limb: 0x1247d0,
      deep: 0x0a2570,
      accent: 0xffcf3f,
      shoe: 0x1d5bff,
      leaf: 0xffe37a,
      inner: 0xffb0c4,
    },
    skills: MOVE_SKILLS,
    attributes: { jump: 82, roll: 68, speed: 88, nerve: 96 },
    prop: 0x2f7dff,
  },
  {
    id: 'lulu',
    name: '鲁鲁',
    latin: 'LULU',
    tagline: '666桥上还有第二关',
    quip: '我的浮木似啦',
    asset: './assets/characters/lulu.glb',
    menuAsset: './assets/characters/lulu-menu.glb',
    palette: {
      body: 0xe62d3f,
      limb: 0xc41f31,
      deep: 0x6e0d18,
      accent: 0xffd34e,
      shoe: 0xe62d3f,
      leaf: 0xffd34e,
      inner: 0xffc1a8,
    },
    skills: MOVE_SKILLS,
    attributes: { jump: 64, roll: 90, speed: 76, nerve: 88 },
    prop: 0xff4d3d,
  },
  {
    id: 'tete',
    name: '特特',
    latin: 'TETE',
    tagline: '航天挥剑者',
    quip: '吼~！他们在那儿！',
    asset: './assets/characters/tete.glb',
    menuAsset: './assets/characters/tete-menu.glb',
    palette: {
      body: 0x26a24a,
      limb: 0x1c8139,
      deep: 0x0b3d1c,
      accent: 0x8fffc2,
      shoe: 0x26a24a,
      leaf: 0xffe37a,
      inner: 0xffb0c4,
    },
    skills: MOVE_SKILLS,
    attributes: { jump: 74, roll: 82, speed: 92, nerve: 70 },
    prop: 0x49e07b,
  },
];

export function clampCharacterIndex(index: number): number {
  const count = CHARACTERS.length;
  return ((index % count) + count) % count;
}

export function characterById(id: string): CharacterDefinition {
  return CHARACTERS.find((character) => character.id === id) ?? CHARACTERS[0];
}

export function characterIndexById(id: string): number {
  const index = CHARACTERS.findIndex((character) => character.id === id);
  return index >= 0 ? index : 0;
}
