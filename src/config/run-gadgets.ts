export const RUN_GADGET_RULES = {
  warningSeconds: 5,
  spikeFlightSeconds: 2,
  firstWarning: 22,
  repeatWarning: 33,
  firstPickupLead: 17,
  pickupSpacing: 69,
  pickupSearchAhead: 94,
  pickupRadius: 0.83,
  inventoryLimit: 9,

  frostFlightSeconds: 0.48,
  fireFlightSeconds: 0.8,
  hiveFlightSeconds: 0.12,
  edgeSeconds: 1.8,
  burnSeconds: 6,
  burnLead: 7,
  feverSeconds: 8,
  clearBasePoints: 40,
  clearMultiplier: 2,
  feverCoinMultiplier: 2,
  chargeSeconds: 30,
};

export const RUN_GADGETS = {
  nannan: { name: '杜瓦冷罐', key: 'nannan-dewar', color: '#86e4ff', effect: 'ice', proactive: true },
  lulu: { name: '燃烧弹', key: 'lulu-incendiary', color: '#ffb45d', effect: 'fire', proactive: true },
  tete: { name: '哨兵母巢', key: 'tete-hive-closed', color: '#dcb6ff', effect: 'goo', proactive: true },
} as const;

export type RunGadgetId = keyof typeof RUN_GADGETS;
export type GadgetEffect = typeof RUN_GADGETS[RunGadgetId]['effect'];
export type GadgetUse = 'counter' | 'active';

/** 动作出手帧（秒），与 `run-gadget-pose.ts` 的关键帧对齐：反手后抛 / 过肩前抛 / 弯腰拍地。 */
export function gadgetRelease(kind: RunGadgetId, mode: GadgetUse): number {
  return kind === 'tete' ? .25 : mode === 'active' ? .22 : .21;
}

export function gadgetId(character: string): RunGadgetId {
  return character === 'lulu' || character === 'tete' ? character : 'nannan';
}
