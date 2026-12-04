// Packs Blender Cycles lightmap/AO PNGs -> 8 WebP files and merges TEXCOORD_1 (UV1)
// onto NativeHallMatched and NativeHallMobile opaque primitives in halls.glb,
// preserving all original nodes, materials, POSITION/NORMAL/TEXCOORD_0/COLOR_0,
// exact triangle counts/order, and meshopt compression.
//
// Run: node tools/bake/pack_halls_lightmaps.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

const ROOT = process.cwd();
const ORIG_GLB = path.join(ROOT, 'assets-src', 'halls.orig.glb');
const OUT_GLB = path.join(ROOT, 'public', 'assets', 'architecture', 'halls.glb');
const BAKE_OUT = path.join(ROOT, 'tools', 'bake', '_out_halls');
const LM_DIR = path.join(ROOT, 'public', 'assets', 'architecture', 'lightmaps');

function createTypedArray(componentType, length) {
  switch (componentType) {
    case 5120:
      return new Int8Array(length);
    case 5121:
      return new Uint8Array(length);
    case 5122:
      return new Int16Array(length);
    case 5123:
      return new Uint16Array(length);
    case 5125:
      return new Uint32Array(length);
    case 5126:
      return new Float32Array(length);
    default:
      throw new Error(`Unsupported componentType: ${componentType}`);
  }
}

function quantizeUv1(v) {
  const clamped = Math.min(1, Math.max(0, v));
  return Math.round(clamped * 65535);
}

async function convertTextures() {
  fs.mkdirSync(LM_DIR, { recursive: true });
  const matchedLm = path.join(BAKE_OUT, 'hall-matched-lm-2048.png');
  const matchedAo = path.join(BAKE_OUT, 'hall-matched-ao-2048.png');
  const mobileLm = path.join(BAKE_OUT, 'hall-mobile-lm-1024.png');
  const mobileAo = path.join(BAKE_OUT, 'hall-mobile-ao-1024.png');

  const tasks = [
    { src: matchedLm, baseSize: 2048, dst: path.join(LM_DIR, 'hall-matched-lm-2048.webp'), size: 2048, webp: { quality: 90, effort: 6 } },
    { src: matchedLm, baseSize: 2048, dst: path.join(LM_DIR, 'hall-matched-lm-1024.webp'), size: 1024, webp: { quality: 88, effort: 6 } },
    { src: matchedAo, baseSize: 2048, dst: path.join(LM_DIR, 'hall-matched-ao-2048.webp'), size: 2048, webp: { quality: 86, effort: 6 } },
    { src: matchedAo, baseSize: 2048, dst: path.join(LM_DIR, 'hall-matched-ao-1024.webp'), size: 1024, webp: { quality: 84, effort: 6 } },
    { src: mobileLm, baseSize: 1024, dst: path.join(LM_DIR, 'hall-mobile-lm-1024.webp'), size: 1024, webp: { quality: 90, effort: 6 } },
    { src: mobileLm, baseSize: 1024, dst: path.join(LM_DIR, 'hall-mobile-lm-512.webp'), size: 512, webp: { quality: 88, effort: 6 } },
    { src: mobileAo, baseSize: 1024, dst: path.join(LM_DIR, 'hall-mobile-ao-1024.webp'), size: 1024, webp: { quality: 86, effort: 6 } },
    { src: mobileAo, baseSize: 1024, dst: path.join(LM_DIR, 'hall-mobile-ao-512.webp'), size: 512, webp: { quality: 84, effort: 6 } },
  ];

  for (const t of tasks) {
    if (!fs.existsSync(t.src)) throw new Error(`Missing baked PNG: ${t.src}`);
    let pipe = sharp(t.src);
    if (t.size !== t.baseSize) {
      pipe = pipe.resize(t.size, t.size, { kernel: 'lanczos3' });
    }
    await pipe.webp(t.webp).toFile(t.dst);
    const bytes = fs.statSync(t.dst).size;
    console.log(`[pack] Wrote ${path.relative(ROOT, t.dst)} (${(bytes / 1024).toFixed(1)} KB)`);
  }
}

function injectUv1OnPrimitive(doc, prim, uv1Floats, label) {
  const idxAcc = prim.getIndices();
  if (!idxAcc) throw new Error(`Primitive ${label} has no index buffer`);
  const origIndices = idxAcc.getArray();
  const loopCount = origIndices.length;
  if (uv1Floats.length !== loopCount * 2) {
    throw new Error(
      `UV1 loop count mismatch for ${label}: expected ${loopCount * 2} floats, got ${uv1Floats.length}`,
    );
  }

  const semantics = prim.listSemantics();
  const srcAttrs = semantics.map((sem) => {
    const acc = prim.getAttribute(sem);
    return {
      semantic: sem,
      acc,
      array: acc.getArray(),
      elementSize: acc.getElementSize(),
      componentType: acc.getComponentType(),
      type: acc.getType(),
      normalized: acc.getNormalized(),
    };
  });

  const origVertCount = srcAttrs[0].acc.getCount();
  const keyToNewVert = new Map();
  const newToOrigVert = [];
  const newUv1 = [];
  const newIndices = new Uint32Array(loopCount);

  for (let k = 0; k < loopCount; k++) {
    const origV = origIndices[k];
    const qu = quantizeUv1(uv1Floats[k * 2]);
    const qv = quantizeUv1(uv1Floats[k * 2 + 1]);
    const key = (BigInt(origV) << 32n) | (BigInt(qu) << 16n) | BigInt(qv);
    let newV = keyToNewVert.get(key);
    if (newV === undefined) {
      newV = newToOrigVert.length;
      keyToNewVert.set(key, newV);
      newToOrigVert.push(origV);
      newUv1.push(qu, qv);
    }
    newIndices[k] = newV;
  }

  const newVertCount = newToOrigVert.length;
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();

  for (const attr of srcAttrs) {
    const outArr = createTypedArray(attr.componentType, newVertCount * attr.elementSize);
    const sz = attr.elementSize;
    for (let nv = 0; nv < newVertCount; nv++) {
      const ov = newToOrigVert[nv];
      const srcOff = ov * sz;
      const dstOff = nv * sz;
      for (let c = 0; c < sz; c++) {
        outArr[dstOff + c] = attr.array[srcOff + c];
      }
    }
    const newAcc = doc
      .createAccessor()
      .setType(attr.type)
      .setArray(outArr)
      .setNormalized(attr.normalized)
      .setBuffer(buffer);
    prim.setAttribute(attr.semantic, newAcc);
  }

  const uv1Acc = doc
    .createAccessor()
    .setType('VEC2')
    .setArray(new Uint16Array(newUv1))
    .setNormalized(true)
    .setBuffer(buffer);
  prim.setAttribute('TEXCOORD_1', uv1Acc);

  const indexArr = newVertCount <= 65535 ? new Uint16Array(newIndices) : newIndices;
  const newIdxAcc = doc.createAccessor().setType('SCALAR').setArray(indexArr).setBuffer(buffer);
  prim.setIndices(newIdxAcc);

  console.log(
    `[pack] ${label}: verts ${origVertCount} -> ${newVertCount} (+${newVertCount - origVertCount} UV1 seam splits), tris ${loopCount / 3}`,
  );
}

async function mergeHallsGlb() {
  if (!fs.existsSync(ORIG_GLB)) throw new Error(`Missing backup GLB: ${ORIG_GLB}`);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  const doc = await io.read(ORIG_GLB);

  for (const prefix of ['hall-mobile', 'hall-matched']) {
    const uv1JsonPath = path.join(BAKE_OUT, `${prefix}-uv1.json`);
    const uv1BinPath = path.join(BAKE_OUT, `${prefix}-uv1.bin`);
    const meta = JSON.parse(fs.readFileSync(uv1JsonPath, 'utf8'));
    const binBuf = fs.readFileSync(uv1BinPath);

    const targetNode = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === meta.variant);
    if (!targetNode || !targetNode.getMesh()) {
      throw new Error(`Node ${meta.variant} with mesh not found in ${ORIG_GLB}`);
    }

    const mesh = targetNode.getMesh();
    const primByMat = new Map();
    for (const prim of mesh.listPrimitives()) {
      const matName = prim.getMaterial()?.getName();
      if (matName && !primByMat.has(matName)) primByMat.set(matName, prim);
    }

    for (const primMeta of meta.primitives) {
      const prim = primByMat.get(primMeta.material);
      if (!prim) throw new Error(`Primitive with material ${primMeta.material} not found on ${meta.variant}`);
      const slice = binBuf.subarray(primMeta.byteOffset, primMeta.byteOffset + primMeta.byteLength);
      const uv1Floats = new Float32Array(slice.buffer, slice.byteOffset, slice.byteLength / 4);
      injectUv1OnPrimitive(doc, prim, uv1Floats, `${meta.variant}:${primMeta.material}`);
    }
  }

  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(OUT_GLB, doc);

  const origSize = fs.statSync(ORIG_GLB).size;
  const outSize = fs.statSync(OUT_GLB).size;
  console.log(
    `[pack] Wrote ${path.relative(ROOT, OUT_GLB)}: ${(origSize / 1048576).toFixed(2)} MB -> ${(outSize / 1048576).toFixed(2)} MB`,
  );
}

await convertTextures();
await mergeHallsGlb();
