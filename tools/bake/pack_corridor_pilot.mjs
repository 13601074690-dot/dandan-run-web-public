// Packs Blender Cycles lightmap/AO PNGs -> 1024 & 512 WebPs (16 files) and merges
// TEXCOORD_1 (UV1) onto all 4 corridor variants' opaque primitives in corridor.glb
// (starting from assets-src/corridor.orig.glb), leaving glass, decals, emissives,
// and side props untouched, then re-applies meshopt ('medium').
//
// Run: node tools/bake/pack_corridor_pilot.mjs
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);

const ROOT = process.cwd();
const ORIG_GLB = path.join(ROOT, 'assets-src', 'corridor.orig.glb');
const OUT_GLB = path.join(ROOT, 'public', 'assets', 'architecture', 'corridor.glb');
const BAKE_OUT = path.join(ROOT, 'tools', 'bake', '_out_corridors');
const LM_DIR = path.join(ROOT, 'public', 'assets', 'architecture', 'lightmaps');

const VARIANT_SLUGS = ['wide-straight', 'complete-alcove', 'widen-entry', 'narrow-exit'];

// Precompute sRGB [0..255] -> linear [0..1] LUT for ringing-free 2x2 mip downsampling
const SRGB_TO_LIN = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function linToSrgbByte(x) {
  const c = Math.min(1, Math.max(0, x));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(255, Math.max(0, s * 255)));
}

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

async function downsampleHalfWebp(srcPath, dstPath, srgb, webpOpts) {
  const { data, info } = await sharp(srcPath).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 1024 || info.height !== 1024 || info.channels !== 3) {
    throw new Error(`Expected 1024x1024 RGB image for ${srcPath}, got ${info.width}x${info.height}x${info.channels}`);
  }
  const halfW = 512;
  const halfH = 512;
  const out = Buffer.allocUnsafe(halfW * halfH * 3);
  const stride = info.width * 3;

  for (let y = 0; y < halfH; y++) {
    const sy = y * 2;
    const row0 = sy * stride;
    const row1 = (sy + 1) * stride;
    for (let x = 0; x < halfW; x++) {
      const sx = x * 6;
      const dstOff = (y * halfW + x) * 3;
      const o00 = row0 + sx;
      const o01 = o00 + 3;
      const o10 = row1 + sx;
      const o11 = o10 + 3;
      for (let c = 0; c < 3; c++) {
        if (srgb) {
          const avgLin =
            (SRGB_TO_LIN[data[o00 + c]] +
              SRGB_TO_LIN[data[o01 + c]] +
              SRGB_TO_LIN[data[o10 + c]] +
              SRGB_TO_LIN[data[o11 + c]]) *
            0.25;
          out[dstOff + c] = linToSrgbByte(avgLin);
        } else {
          out[dstOff + c] = Math.round((data[o00 + c] + data[o01 + c] + data[o10 + c] + data[o11 + c]) * 0.25);
        }
      }
    }
  }

  await sharp(out, { raw: { width: halfW, height: halfH, channels: 3 } })
    .webp(webpOpts)
    .toFile(dstPath);
}

async function convertTextures(slugs) {
  fs.mkdirSync(LM_DIR, { recursive: true });
  for (const slug of slugs) {
    const lmPng = path.join(BAKE_OUT, `${slug}-lm-1024.png`);
    const aoPng = path.join(BAKE_OUT, `${slug}-ao-1024.png`);
    if (!fs.existsSync(lmPng)) throw new Error(`Missing baked lightmap: ${lmPng}`);
    if (!fs.existsSync(aoPng)) throw new Error(`Missing baked AO: ${aoPng}`);

    const lm1024 = path.join(LM_DIR, `${slug}-lm-1024.webp`);
    const lm512 = path.join(LM_DIR, `${slug}-lm-512.webp`);
    const ao1024 = path.join(LM_DIR, `${slug}-ao-1024.webp`);
    const ao512 = path.join(LM_DIR, `${slug}-ao-512.webp`);

    await sharp(lmPng).removeAlpha().webp({ quality: 90, effort: 6 }).toFile(lm1024);
    await downsampleHalfWebp(lmPng, lm512, true, { quality: 88, effort: 6 });
    await sharp(aoPng).removeAlpha().webp({ quality: 86, effort: 6 }).toFile(ao1024);
    await downsampleHalfWebp(aoPng, ao512, false, { quality: 84, effort: 6 });

    for (const dst of [lm1024, lm512, ao1024, ao512]) {
      const bytes = fs.statSync(dst).size;
      console.log(`[pack] Wrote ${path.relative(ROOT, dst)} (${(bytes / 1024).toFixed(1)} KB)`);
    }
  }
}

function injectUv1OnPrimitive(doc, prim, uv1Floats, variantName, matName) {
  const idxAcc = prim.getIndices();
  if (!idxAcc) throw new Error(`Primitive ${variantName}/${matName} has no index buffer`);
  const origIndices = idxAcc.getArray();
  const loopCount = origIndices.length;
  if (uv1Floats.length !== loopCount * 2) {
    throw new Error(
      `UV1 loop count mismatch for ${variantName}/${matName}: expected ${loopCount * 2} floats, got ${uv1Floats.length}`,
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
  if (origVertCount >= 2097152) {
    throw new Error(`Vertex count too large for packed key in ${variantName}/${matName}: ${origVertCount}`);
  }
  const keyToNewVert = new Map();
  const newToOrigVert = [];
  const newUv1 = [];
  const newIndices = new Uint32Array(loopCount);

  for (let k = 0; k < loopCount; k++) {
    const origV = origIndices[k];
    const qu = quantizeUv1(uv1Floats[k * 2]);
    const qv = quantizeUv1(uv1Floats[k * 2 + 1]);
    // Key fits safely in JS Number (21 + 16 + 16 = 53 bits)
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

  console.log(
    `[pack] ${variantName} / ${matName}: verts ${origVertCount} -> ${newVertCount} (+${newVertCount - origVertCount} UV1 seam splits), tris ${loopCount / 3}`,
  );
}

async function mergeCorridorGlb(slugs) {
  if (!fs.existsSync(ORIG_GLB)) throw new Error(`Missing backup GLB: ${ORIG_GLB}`);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

  const doc = await io.read(ORIG_GLB);

  for (const slug of slugs) {
    const uv1Json = path.join(BAKE_OUT, `${slug}-uv1.json`);
    const uv1Bin = path.join(BAKE_OUT, `${slug}-uv1.bin`);
    if (!fs.existsSync(uv1Json) || !fs.existsSync(uv1Bin)) {
      throw new Error(`Missing UV1 data for ${slug} in ${BAKE_OUT}`);
    }
    const meta = JSON.parse(fs.readFileSync(uv1Json, 'utf8'));
    const binBuf = fs.readFileSync(uv1Bin);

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
      if (matName) primByMat.set(matName, prim);
    }

    for (const primMeta of meta.primitives) {
      const prim = primByMat.get(primMeta.material);
      if (!prim) throw new Error(`Primitive with material ${primMeta.material} not found on ${meta.variant}`);
      const slice = binBuf.subarray(primMeta.byteOffset, primMeta.byteOffset + primMeta.byteLength);
      const uv1Floats = new Float32Array(slice.buffer, slice.byteOffset, slice.byteLength / 4);
      injectUv1OnPrimitive(doc, prim, uv1Floats, meta.variant, primMeta.material);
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

const onlyArg = process.argv.find((a) => a.startsWith('--variants='));
const selectedSlugs = onlyArg
  ? onlyArg
      .split('=')[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  : VARIANT_SLUGS;

await convertTextures(selectedSlugs);
await mergeCorridorGlb(selectedSlugs);
