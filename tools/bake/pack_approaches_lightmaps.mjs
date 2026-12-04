// Packs Blender Cycles lightmap/AO PNGs -> WebP and injects TEXCOORD_1 (UV1)
// onto OriginalApproachE and OriginalApproachF opaque meshes in original-approaches.glb,
// preserving all node extras (sourceMaterial, runtimeMaterialHint, sourceObject, etc.),
// attributes (POSITION, NORMAL, TEXCOORD_0, COLOR_0), and re-applying meshopt ('medium').
//
// Run: node tools/bake/pack_approaches_lightmaps.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

const ROOT = process.cwd();
const ORIG_GLB = path.join(ROOT, 'assets-src', 'original-approaches.orig.glb');
const OUT_GLB = path.join(ROOT, 'public', 'assets', 'architecture', 'original-approaches.glb');
const BAKE_OUT = path.join(ROOT, 'tools', 'bake', '_out_approaches');
const LM_DIR = path.join(ROOT, 'public', 'assets', 'architecture', 'lightmaps');

const UV1_JSON = path.join(BAKE_OUT, 'approaches-uv1.json');
const UV1_BIN = path.join(BAKE_OUT, 'approaches-uv1.bin');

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
  const tasks = [];
  for (const key of ['approach-e', 'approach-f']) {
    const lmSrc = path.join(BAKE_OUT, `${key}-lm-1024.png`);
    const aoSrc = path.join(BAKE_OUT, `${key}-ao-1024.png`);
    if (!fs.existsSync(lmSrc)) throw new Error(`Missing ${lmSrc}`);
    if (!fs.existsSync(aoSrc)) throw new Error(`Missing ${aoSrc}`);

    tasks.push(
      { src: lmSrc, dst: path.join(LM_DIR, `${key}-lm-1024.webp`), size: 1024, webp: { quality: 90, effort: 6 } },
      { src: lmSrc, dst: path.join(LM_DIR, `${key}-lm-512.webp`), size: 512, webp: { quality: 88, effort: 6 } },
      { src: aoSrc, dst: path.join(LM_DIR, `${key}-ao-1024.webp`), size: 1024, webp: { quality: 86, effort: 6 } },
      { src: aoSrc, dst: path.join(LM_DIR, `${key}-ao-512.webp`), size: 512, webp: { quality: 84, effort: 6 } },
    );
  }

  for (const t of tasks) {
    let pipe = sharp(t.src);
    if (t.size !== 1024) {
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

  // Blender's glTF importer drops duplicate-index degenerate triangles (i0===i1 || i1===i2 || i0===i2).
  let validLoopCount = 0;
  for (let k = 0; k < loopCount; k += 3) {
    const a = origIndices[k];
    const b = origIndices[k + 1];
    const c = origIndices[k + 2];
    if (a !== b && b !== c && a !== c) validLoopCount += 3;
  }

  if (uv1Floats.length !== validLoopCount * 2) {
    throw new Error(
      `UV1 loop count mismatch for ${label}: expected ${validLoopCount * 2} floats (total loops=${loopCount}), got ${uv1Floats.length}`,
    );
  }

  // Expand UV1 float stream to full glTF loopCount (assigning surviving vertex UV to skipped zero-area tris)
  const fullUv1Floats = new Float32Array(loopCount * 2);
  const vertUvFallback = new Map();
  let srcOff = 0;
  for (let k = 0; k < loopCount; k += 3) {
    const a = origIndices[k];
    const b = origIndices[k + 1];
    const c = origIndices[k + 2];
    if (a !== b && b !== c && a !== c) {
      for (let corner = 0; corner < 3; corner++) {
        const u = uv1Floats[srcOff++];
        const v = uv1Floats[srcOff++];
        fullUv1Floats[(k + corner) * 2] = u;
        fullUv1Floats[(k + corner) * 2 + 1] = v;
        const vid = origIndices[k + corner];
        if (!vertUvFallback.has(vid)) vertUvFallback.set(vid, [u, v]);
      }
    }
  }
  for (let k = 0; k < loopCount; k += 3) {
    const a = origIndices[k];
    const b = origIndices[k + 1];
    const c = origIndices[k + 2];
    if (a === b || b === c || a === c) {
      const fb = vertUvFallback.get(a) ?? vertUvFallback.get(b) ?? vertUvFallback.get(c) ?? [0.5, 0.5];
      for (let corner = 0; corner < 3; corner++) {
        fullUv1Floats[(k + corner) * 2] = fb[0];
        fullUv1Floats[(k + corner) * 2 + 1] = fb[1];
      }
    }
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
  if (origVertCount >= 2000000) {
    throw new Error(`Vertex count exceeds safe numeric key range on ${label}: ${origVertCount}`);
  }

  const keyToNewVert = new Map();
  const newToOrigVert = [];
  const newUv1 = [];
  const newIndices = new Uint32Array(loopCount);

  for (let k = 0; k < loopCount; k++) {
    const origV = origIndices[k];
    const qu = quantizeUv1(fullUv1Floats[k * 2]);
    const qv = quantizeUv1(fullUv1Floats[k * 2 + 1]);
    const key = (origV * 65536 + qu) * 65536 + qv;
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

  return { origVertCount, newVertCount, tris: loopCount / 3 };
}

async function mergeApproachesGlb() {
  if (!fs.existsSync(ORIG_GLB)) throw new Error(`Missing backup GLB: ${ORIG_GLB}`);
  const meta = JSON.parse(fs.readFileSync(UV1_JSON, 'utf8'));
  const binBuf = fs.readFileSync(UV1_BIN);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  const doc = await io.read(ORIG_GLB);
  const root = doc.getRoot();

  const expectedExtras = new Map();
  for (const approachName of ['OriginalApproachE', 'OriginalApproachF']) {
    const approachNode = root.listNodes().find((n) => n.getName() === approachName);
    if (!approachNode) throw new Error(`Missing ${approachName} in ${ORIG_GLB}`);
    expectedExtras.set(approachName, structuredClone(approachNode.getExtras()));
    for (const child of approachNode.listChildren()) {
      expectedExtras.set(`${approachName}/${child.getName()}`, structuredClone(child.getExtras()));
    }
  }

  const statsByApproach = { OriginalApproachE: { meshes: 0, tris: 0, splitVerts: 0 }, OriginalApproachF: { meshes: 0, tris: 0, splitVerts: 0 } };
  const bakedSet = new Set();

  for (const entry of meta.meshes) {
    const approachNode = root.listNodes().find((n) => n.getName() === entry.approach);
    if (!approachNode) throw new Error(`Approach node ${entry.approach} not found`);
    const childNode = approachNode.listChildren().find((c) => c.getName() === entry.nodeName);
    if (!childNode || !childNode.getMesh()) {
      throw new Error(`Mesh node ${entry.approach}/${entry.nodeName} not found`);
    }
    const prims = childNode.getMesh().listPrimitives();
    if (prims.length !== 1) {
      throw new Error(`Expected 1 primitive on ${entry.approach}/${entry.nodeName}, got ${prims.length}`);
    }
    const slice = binBuf.subarray(entry.byteOffset, entry.byteOffset + entry.byteLength);
    const uv1Floats = new Float32Array(slice.buffer, slice.byteOffset, slice.byteLength / 4);
    const res = injectUv1OnPrimitive(doc, prims[0], uv1Floats, `${entry.approach}/${entry.nodeName}`);
    bakedSet.add(`${entry.approach}/${entry.nodeName}`);
    const st = statsByApproach[entry.approach];
    st.meshes++;
    st.tris += res.tris;
    st.splitVerts += res.newVertCount - res.origVertCount;
  }

  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(OUT_GLB, doc);

  // Verify output GLB round-trip: extras.sourceMaterial, attributes, meshopt
  const verifyDoc = await io.read(OUT_GLB);
  const vRoot = verifyDoc.getRoot();
  for (const approachName of ['OriginalApproachE', 'OriginalApproachF']) {
    const approachNode = vRoot.listNodes().find((n) => n.getName() === approachName);
    assert.ok(approachNode, `Missing ${approachName} after write`);
    assert.deepEqual(approachNode.getExtras(), expectedExtras.get(approachName), `Root extras altered on ${approachName}`);
    for (const child of approachNode.listChildren()) {
      const key = `${approachName}/${child.getName()}`;
      assert.deepEqual(child.getExtras(), expectedExtras.get(key), `Extras altered on ${key}`);
      const prim = child.getMesh().listPrimitives()[0];
      const sems = new Set(prim.listSemantics());
      for (const req of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0']) {
        assert.ok(sems.has(req), `Missing ${req} on ${key}`);
      }
      if (bakedSet.has(key)) {
        assert.ok(sems.has('TEXCOORD_1'), `Missing TEXCOORD_1 on baked mesh ${key}`);
      } else {
        assert.ok(!sems.has('TEXCOORD_1'), `Unexpected TEXCOORD_1 on non-baked mesh ${key}`);
      }
    }
  }

  const origSize = fs.statSync(ORIG_GLB).size;
  const outSize = fs.statSync(OUT_GLB).size;
  console.log('[pack] Stats by approach:', statsByApproach);
  console.log(
    `[pack] Verified & wrote ${path.relative(ROOT, OUT_GLB)}: ${(origSize / 1048576).toFixed(2)} MB -> ${(outSize / 1048576).toFixed(2)} MB`,
  );
}

await convertTextures();
await mergeApproachesGlb();
