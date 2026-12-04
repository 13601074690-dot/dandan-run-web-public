import {
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';

export const spaceCityBakedShadowUniforms = {
  /** Cool-blue subtractive shadow tint harmonized with Space City sky fill (`0x549ce8` / `0x7cb2ea`). */
  uBakedShadowTint: { value: new Color(0.18, 0.25, 0.40) },
  /** Minimum cool-blue ambient shadow floor so overlapping baked & dynamic shadows never crush to black. */
  uBakedShadowFloor: { value: new Color(0.13, 0.19, 0.31) },
};

export interface SceneLights {
  hemisphere: HemisphereLight;
  sun: DirectionalLight;
  fill: DirectionalLight;
  rimBounce: DirectionalLight;
  sunDir: Vector3;
  setMobileShadowBudget: (mobile: boolean) => void;
  updateFocus: (
    focus: Vector3,
    corridorForward: Vector3 | null,
    dt: number,
    shadowsEnabled: boolean,
  ) => void;
}

/**
 * 构建航天基地总裁厅专属高动态范围（HDR）程序化环境盒供 PMREM 预卷积：
 * - 右侧巨幅高亮暖白太阳落地窗面（提供金属/微晶石地面的锐利太阳镜面高光）
 * - 顶部嵌入式线性冷白 LED 灯带阵列（让走廊地面与合金表面自然映出顶部灯条）
 * - 清冷高空天光穹顶 + 晴空海面青蓝反射补光 + 暖白微晶石地面漫反射
 */
function buildSpaceCityPmremScene(): { scene: Scene; dispose: () => void } {
  const envScene = new Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const shellGeo = new BoxGeometry(40, 22, 40);
  const shellMat = new MeshBasicMaterial({ color: new Color(0.24, 0.32, 0.42), side: BackSide, toneMapped: false });
  envScene.add(new Mesh(shellGeo, shellMat));
  disposables.push(shellGeo, shellMat);

  const addPanel = (
    size: [number, number],
    pos: [number, number, number],
    rot: [number, number, number],
    rgb: [number, number, number],
  ): void => {
    const geo = new PlaneGeometry(size[0], size[1]);
    const mat = new MeshBasicMaterial({
      color: new Color(rgb[0], rgb[1], rgb[2]),
      side: BackSide,
      toneMapped: false,
    });
    const m = new Mesh(geo, mat);
    const g = new Group();
    m.rotation.y = Math.PI;
    g.add(m);
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(g);
    disposables.push(geo, mat);
  };

  // 清冷高空天光顶棚
  addPanel([36, 36], [0, 10.8, 0], [Math.PI / 2, 0, 0], [1.15, 1.48, 1.92]);
  // 抛光微晶石暖调地面漫反射反弹
  addPanel([36, 36], [0, -10.8, 0], [-Math.PI / 2, 0, 0], [0.95, 0.88, 0.78]);
  // 右侧巨幅落地玻璃窗暖白烈日主光源面（HDR 强度 ~ 6.5）
  addPanel([34, 14], [-19.6, 2.2, 0], [0, Math.PI / 2, 0], [6.4, 5.8, 4.9]);
  // 左侧哈夫克深色拉丝钛合金内墙对比面 + 冷蓝间接天光
  addPanel([34, 14], [19.6, 1.0, 0], [0, -Math.PI / 2, 0], [0.42, 0.56, 0.76]);

  // 顶部嵌入式线性冷白 LED 灯带（反射在走廊地面与武器/障碍金属面上极具科技奢华感）
  for (const z of [-12, -4, 4, 12]) {
    addPanel([12, 0.85], [0, 10.6, z], [Math.PI / 2, 0, 0], [4.2, 4.7, 5.4]);
  }
  // 窗框深色立柱切割条（让落地窗环境反射自带真实竖向格栅明暗节奏！）
  for (const z of [-13.5, -9, -4.5, 0, 4.5, 9, 13.5]) {
    const ribGeo = new BoxGeometry(0.4, 15, 0.55);
    const ribMat = new MeshStandardMaterial({ color: 0x1a2028, roughness: 0.35, metalness: 0.8 });
    const rib = new Mesh(ribGeo, ribMat);
    rib.position.set(-19.2, 2.0, z);
    envScene.add(rib);
    disposables.push(ribGeo, ribMat);
  }

  return {
    scene: envScene,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function setupEnvironment(scene: Scene, renderer: WebGLRenderer): SceneLights {
  // 主外景由 OceanSkyDome 实时水天一色海洋天空穹顶渲染；此处保留同色系晴空海雾底色作为兜底与远景雾效
  scene.background = new Color(0xc4e2f4);
  scene.fog = new Fog(0xc8e4f5, 185, 480);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const pmrem = new PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const studio = buildSpaceCityPmremScene();
  const environment = pmrem.fromScene(studio.scene, 0.028).texture;
  studio.dispose();
  pmrem.dispose();

  scene.environment = environment;
  scene.environmentIntensity = 0.36;

  // 再压深一档暗部底光，强化冷蓝阴影与暖白烈日光斑的高反差明暗切割（Chiaroscuro）
  const hemisphere = new HemisphereLight(0x7cb2ea, 0x2c303a, 0.22);
  hemisphere.position.set(0, 18, 0);
  scene.add(hemisphere);

  // 主太阳光（更高直射照度对比 + 紧致锐利半影；PC 2048² / 手机端动态切换 1024² 省 75% 阴影带宽）
  let shadowResolution = 2048;
  const sun = new DirectionalLight(0xffefd2, 3.78);
  sun.position.set(10, 16, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowResolution, shadowResolution);
  sun.shadow.camera.near = 1.5;
  sun.shadow.camera.far = 78;
  const extent = 23;
  sun.shadow.camera.left = -extent;
  sun.shadow.camera.right = extent;
  sun.shadow.camera.top = extent;
  sun.shadow.camera.bottom = -extent;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.028;
  sun.shadow.radius = 1.45;
  scene.add(sun);
  scene.add(sun.target);

  // 背光侧清冷天光补光（压低一档以保留深邃冷蓝窗框与角色投地阴影）
  const fill = new DirectionalLight(0x549ce8, 0.20);
  fill.position.set(14, 9, -6);
  scene.add(fill);
  scene.add(fill.target);

  // 受光地面二次暖白微弱反弹光
  const rimBounce = new DirectionalLight(0xffdab0, 0.16);
  rimBounce.position.set(-8, -5, 6);
  scene.add(rimBounce);
  scene.add(rimBounce.target);

  renderer.toneMappingExposure = 1.01;

  const setMobileShadowBudget = (mobile: boolean): void => {
    const nextRes = mobile ? 768 : 2048;
    const nextExtent = mobile ? 16 : 23;
    if (sun.shadow.camera.right !== nextExtent) {
      sun.shadow.camera.left = -nextExtent;
      sun.shadow.camera.right = nextExtent;
      sun.shadow.camera.top = nextExtent;
      sun.shadow.camera.bottom = -nextExtent;
      sun.shadow.camera.updateProjectionMatrix();
    }
    if (shadowResolution === nextRes) return;
    shadowResolution = nextRes;
    sun.shadow.mapSize.set(nextRes, nextRes);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  };

  const smoothedSunDir = new Vector3(0.58, 0.76, -0.30).normalize();
  const desiredSunDir = new Vector3();
  const rightVec = new Vector3();
  const snappedFocus = new Vector3();

  const updateFocus = (
    focus: Vector3,
    corridorForward: Vector3 | null,
    dt: number,
    shadowsEnabled: boolean,
  ): void => {
    if (sun.castShadow !== shadowsEnabled) {
      sun.castShadow = shadowsEnabled;
    }
    if (corridorForward && corridorForward.lengthSq() > 1e-4) {
      // 跑局中右侧为落地玻璃幕墙（~25° 低仰角穿窗烈日：避开屋檐遮挡，把整排落地窗竖框明暗条纹投满整条走廊地面与左墙！）
      rightVec.set(-corridorForward.z, 0, corridorForward.x).normalize();
      desiredSunDir
        .set(0, 0, 0)
        .addScaledVector(rightVec, 0.88)
        .addScaledVector(corridorForward, -0.22)
        .setY(0.42)
        .normalize();
      const blend = dt > 0 ? 1 - Math.exp(-dt * 3.2) : 1;
      smoothedSunDir.lerp(desiredSunDir, blend).normalize();
    } else {
      // 总裁大厅 / 选角界面：从右前上方开阔天窗侧斜射入厅（避开左侧售货机与后方走廊遮挡），在抛光地面投出深邃清晰的三人组实时阴影
      desiredSunDir.set(0.58, 0.76, -0.30).normalize();
      const blend = dt > 0 ? 1 - Math.exp(-dt * 4.5) : 1;
      smoothedSunDir.lerp(desiredSunDir, blend).normalize();
    }

    // 纹素级对齐（Texel Snapping）消除镜头移动时的阴影边缘闪烁（自适应 2048 / 1024 分辨率与视锥范围）
    const texelWorld = (sun.shadow.camera.right * 2) / shadowResolution;
    snappedFocus.set(
      Math.round(focus.x / texelWorld) * texelWorld,
      Math.round(focus.y / texelWorld) * texelWorld,
      Math.round(focus.z / texelWorld) * texelWorld,
    );

    sun.target.position.copy(snappedFocus);
    sun.position.copy(snappedFocus).addScaledVector(smoothedSunDir, 34);
    sun.target.updateMatrixWorld();

    fill.target.position.copy(snappedFocus);
    fill.position.set(
      snappedFocus.x - smoothedSunDir.x * 20,
      snappedFocus.y + 11,
      snappedFocus.z - smoothedSunDir.z * 20,
    );
    fill.target.updateMatrixWorld();

    rimBounce.target.position.copy(snappedFocus).setY(snappedFocus.y + 2.2);
    rimBounce.position.set(
      snappedFocus.x + smoothedSunDir.x * 8,
      snappedFocus.y - 4.5,
      snappedFocus.z + smoothedSunDir.z * 8,
    );
    rimBounce.target.updateMatrixWorld();
  };

  return { hemisphere, sun, fill, rimBounce, sunDir: smoothedSunDir, setMobileShadowBudget, updateFocus };
}
