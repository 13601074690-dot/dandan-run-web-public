export interface RunViewSpec {
  /** 竖向视场角（度）。 */
  fov: number;
  /** 常态奔跑时镜头相对地面的高度（m），保持在 5.10m 廊道门框与 5.47m 屋顶安全余量内。 */
  height: number;
  /** 镜头位于角色身后的跟拍距离（m）。 */
  distance: number;
  /** 镜头注视点相对地面的高度（m）；越低则俯视角度越陡。 */
  lookHeight: number;
  /** 角色跳跃时镜头垂向跟随权重。 */
  jumpFollowWeight: number;
  /** 跳跃上升期的垂向阻尼系数（按 60fps 帧率标定），让起跳上移更跟手。 */
  jumpRiseSmooth: number;
  /** 镜头相对地面的高度软上限（m），保证二段跳上移也不会碰穿天花板。 */
  maxHeightAboveGround: number;
}

/** Device classification is independent of viewport shape: a narrow desktop
 * window keeps the desktop lens, and a phone in landscape keeps its lens. */
export function isMobileBrowser(agent: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  if (!agent) return false;
  return /Android|iPhone|iPad|iPod/i.test(agent.userAgent) || (/Macintosh/i.test(agent.userAgent) && agent.maxTouchPoints > 1);
}

const DESKTOP_RUN_VIEW: RunViewSpec = {
  fov: 56,
  height: 5.25,
  distance: 8.2,
  lookHeight: 1.55,
  jumpFollowWeight: 0.42,
  jumpRiseSmooth: 0.20,
  maxHeightAboveGround: 6.55,
};

const MOBILE_RUN_VIEW: RunViewSpec = {
  fov: 66,
  height: 5.35,
  distance: 8.6,
  lookHeight: 1.50,
  jumpFollowWeight: 0.42,
  jumpRiseSmooth: 0.20,
  maxHeightAboveGround: 6.58,
};

export function runView(mobile: boolean): RunViewSpec {
  return mobile ? MOBILE_RUN_VIEW : DESKTOP_RUN_VIEW;
}
