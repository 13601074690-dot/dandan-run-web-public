// Non-destructive mobile asset compression pipeline for dist-mobile/.
// NEVER modifies public/assets/ — operates strictly on the staged dist-mobile/ output.
//
// Spec (per user selections):
//   - Main characters (nannan/lulu/tete VRM) & jifeng.glb: balanced ~20k-28k tris each
//     using surgical binary GLB/VRM re-stitching (preserves 100% of VRMC_vrm,
//     VRMC_materials_mtoon, VRMC_springBone, skins, nodes, and Nannan fit.json / hood-fit.json).
//   - Character face & rage-hand GLBs + jifeng-opening-happy + luna: proportional decimation.
//   - Character & pursuer textures (embedded + loose): color <= 1024 WebP/JPEG q85, data <= 512.
//   - Props / Obstacles / Collectibles & fidelity textures: resize textures > 1024 only (meshes untouched).
//   - Architecture (halls, corridor, original-approaches, lobby-vending-cluster):
//     light silhouette-preserving decimation (~60-65% tris); scene textures & lighting 100% untouched.
//
// Run after staging dist-mobile/: node tools/optimize-mobile-assets.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const ROOT = process.cwd();
const MOBILE_ASSETS = path.join(ROOT, 'dist-mobile', 'assets');
const CLI_ARGS = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v = 'true'] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const TEST_HALLS_SRC = CLI_ARGS['test-halls'] && CLI_ARGS['test-halls'] !== 'true' ? path.resolve(CLI_ARGS['test-halls']) : null;
const TEST_GLTF_SRC = CLI_ARGS['test-gltf'] && CLI_ARGS['test-gltf'] !== 'true' ? path.resolve(CLI_ARGS['test-gltf']) : null;
const TEST_OUT = CLI_ARGS.out && CLI_ARGS.out !== 'true' ? path.resolve(CLI_ARGS.out) : null;

if (!TEST_HALLS_SRC && !TEST_GLTF_SRC && !fs.existsSync(MOBILE_ASSETS)) {
  console.error('dist-mobile/assets not found — run `node tools/prepare-mobile-web.mjs` first.');
  process.exit(1);
}

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function pad4(n) {
  return (n + 3) & ~3;
}

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error(`Invalid GLB header: ${filePath}`);
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== CHUNK_JSON) throw new Error(`Missing JSON chunk: ${filePath}`);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binHeader = 20 + jsonLen;
  let bin = Buffer.alloc(0);
  if (binHeader + 8 <= buf.length && buf.readUInt32LE(binHeader + 4) === CHUNK_BIN) {
    const binLen = buf.readUInt32LE(binHeader);
    bin = buf.subarray(binHeader + 8, binHeader + 8 + binLen);
  }
  return { json, bin, origSize: buf.length };
}

function writeGlb(filePath, json, bvBuffers) {
  // Collect ONLY live referenced accessor indices so superseded pre-decimation
  // vertex/index buffers are completely purged from the output BIN chunk.
  const liveAccessors = new Set();
  const markAcc = (idx) => {
    if (typeof idx === 'number' && idx >= 0) liveAccessors.add(idx);
  };
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      markAcc(prim.indices);
      for (const aIdx of Object.values(prim.attributes || {})) markAcc(aIdx);
      for (const target of prim.targets || []) {
        for (const aIdx of Object.values(target || {})) markAcc(aIdx);
      }
    }
  }
  for (const skin of json.skins || []) markAcc(skin.inverseBindMatrices);
  for (const anim of json.animations || []) {
    for (const sampler of anim.samplers || []) {
      markAcc(sampler.input);
      markAcc(sampler.output);
    }
  }

  // Remap live accessors cleanly
  const oldAccToNew = new Map();
  const newAccessors = [];
  for (let i = 0; i < (json.accessors || []).length; i += 1) {
    if (!liveAccessors.has(i)) continue;
    oldAccToNew.set(i, newAccessors.length);
    newAccessors.push(json.accessors[i]);
  }
  const remapAcc = (idx) => (typeof idx === 'number' ? oldAccToNew.get(idx) : idx);
  for (const mesh of json.meshes || []) {
    for (const prim of mesh.primitives || []) {
      if (prim.indices != null) prim.indices = remapAcc(prim.indices);
      for (const key of Object.keys(prim.attributes || {})) {
        prim.attributes[key] = remapAcc(prim.attributes[key]);
      }
      for (const target of prim.targets || []) {
        for (const key of Object.keys(target || {})) target[key] = remapAcc(target[key]);
      }
    }
  }
  for (const skin of json.skins || []) {
    if (skin.inverseBindMatrices != null) skin.inverseBindMatrices = remapAcc(skin.inverseBindMatrices);
  }
  for (const anim of json.animations || []) {
    for (const sampler of anim.samplers || []) {
      sampler.input = remapAcc(sampler.input);
      sampler.output = remapAcc(sampler.output);
    }
  }
  json.accessors = newAccessors;

  // Collect referenced bufferView indices from live accessors + images
  const used = new Set();
  const markBv = (idx) => {
    if (typeof idx === 'number' && idx >= 0) used.add(idx);
  };
  for (const acc of json.accessors || []) {
    markBv(acc.bufferView);
    if (acc.sparse) {
      markBv(acc.sparse.indices?.bufferView);
      markBv(acc.sparse.values?.bufferView);
    }
  }
  for (const img of json.images || []) markBv(img.bufferView);

  const oldToNew = new Map();
  const newBvs = [];
  const chunks = [];
  let offset = 0;

  for (let i = 0; i < (json.bufferViews || []).length; i += 1) {
    if (!used.has(i)) continue;
    const oldBv = json.bufferViews[i];
    const data = bvBuffers[i];
    const alignedOffset = pad4(offset);
    if (alignedOffset > offset) {
      chunks.push(Buffer.alloc(alignedOffset - offset));
      offset = alignedOffset;
    }
    const nextBv = { ...oldBv, buffer: 0, byteOffset: offset, byteLength: data.length };
    oldToNew.set(i, newBvs.length);
    newBvs.push(nextBv);
    chunks.push(data);
    offset += data.length;
  }

  const finalBinLen = pad4(offset);
  if (finalBinLen > offset) chunks.push(Buffer.alloc(finalBinLen - offset));
  const binBuf = Buffer.concat(chunks, finalBinLen);

  // Remap bufferView references
  for (const acc of json.accessors || []) {
    if (typeof acc.bufferView === 'number') acc.bufferView = oldToNew.get(acc.bufferView);
    if (acc.sparse?.indices && typeof acc.sparse.indices.bufferView === 'number') {
      acc.sparse.indices.bufferView = oldToNew.get(acc.sparse.indices.bufferView);
    }
    if (acc.sparse?.values && typeof acc.sparse.values.bufferView === 'number') {
      acc.sparse.values.bufferView = oldToNew.get(acc.sparse.values.bufferView);
    }
  }
  for (const img of json.images || []) {
    if (typeof img.bufferView === 'number') img.bufferView = oldToNew.get(img.bufferView);
  }
  json.bufferViews = newBvs;
  json.buffers = [{ byteLength: binBuf.length }];

  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = pad4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.length, 0);
  jsonHdr.writeUInt32LE(CHUNK_JSON, 4);

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.length, 0);
  binHdr.writeUInt32LE(CHUNK_BIN, 4);

  fs.writeFileSync(filePath, Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]));
  return totalLen;
}

function readAccessorRaw(json, bvBuffers, accIdx) {
  const acc = json.accessors[accIdx];
  const bv = json.bufferViews[acc.bufferView];
  const buf = bvBuffers[acc.bufferView];
  const compSize = COMP_BYTES[acc.componentType];
  const numComp = TYPE_COMPS[acc.type];
  const elemSize = compSize * numComp;
  const stride = bv.byteStride || elemSize;
  const baseOffset = acc.byteOffset || 0;
  return { acc, bv, buf, compSize, numComp, elemSize, stride, baseOffset };
}

function readFloatArray(json, bvBuffers, accIdx) {
  const { acc, buf, compSize, numComp, stride, baseOffset } = readAccessorRaw(json, bvBuffers, accIdx);
  const out = new Float32Array(acc.count * numComp);
  const norm = Boolean(acc.normalized);
  for (let i = 0; i < acc.count; i += 1) {
    const rowOff = baseOffset + i * stride;
    for (let c = 0; c < numComp; c += 1) {
      const off = rowOff + c * compSize;
      let val = 0;
      if (acc.componentType === 5126) val = buf.readFloatLE(off);
      else if (acc.componentType === 5121) val = norm ? buf.readUInt8(off) / 255 : buf.readUInt8(off);
      else if (acc.componentType === 5120) val = norm ? Math.max(buf.readInt8(off) / 127, -1) : buf.readInt8(off);
      else if (acc.componentType === 5123) val = norm ? buf.readUInt16LE(off) / 65535 : buf.readUInt16LE(off);
      else if (acc.componentType === 5122) val = norm ? Math.max(buf.readInt16LE(off) / 32767, -1) : buf.readInt16LE(off);
      else if (acc.componentType === 5125) val = buf.readUInt32LE(off);
      out[i * numComp + c] = val;
    }
  }
  return out;
}

function readIndices(json, bvBuffers, accIdx, vertCount) {
  if (accIdx == null) {
    const seq = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i += 1) seq[i] = i;
    return seq;
  }
  const { acc, buf, stride, baseOffset } = readAccessorRaw(json, bvBuffers, accIdx);
  const out = new Uint32Array(acc.count);
  for (let i = 0; i < acc.count; i += 1) {
    const off = baseOffset + i * stride;
    if (acc.componentType === 5123) out[i] = buf.readUInt16LE(off);
    else if (acc.componentType === 5125) out[i] = buf.readUInt32LE(off);
    else if (acc.componentType === 5121) out[i] = buf.readUInt8(off);
    else throw new Error(`Unsupported index componentType: ${acc.componentType}`);
  }
  return out;
}

function classifyDataImages(json) {
  const dataImageIndices = new Set();
  const textureImage = (texIdx) => {
    const tex = json.textures?.[texIdx];
    if (!tex) return -1;
    const webpSrc = tex.extensions?.EXT_texture_webp?.source;
    return typeof webpSrc === 'number' ? webpSrc : typeof tex.source === 'number' ? tex.source : -1;
  };
  for (const mat of json.materials || []) {
    for (const ref of [
      mat.normalTexture,
      mat.occlusionTexture,
      mat.pbrMetallicRoughness?.metallicRoughnessTexture,
    ]) {
      if (ref && typeof ref.index === 'number') {
        const imgIdx = textureImage(ref.index);
        if (imgIdx >= 0) dataImageIndices.add(imgIdx);
      }
    }
  }
  return dataImageIndices;
}

function compactAttributeBuffer(json, bvBuffers, accIdx, remap, uniqueVerts) {
  const { acc, buf, elemSize, stride, baseOffset } = readAccessorRaw(json, bvBuffers, accIdx);
  const outBuf = Buffer.alloc(uniqueVerts * elemSize);
  const limit = Math.min(acc.count, remap.length);
  for (let oldIdx = 0; oldIdx < limit; oldIdx += 1) {
    const newIdx = remap[oldIdx];
    if (newIdx === undefined || newIdx === 0xffffffff) continue;
    const srcStart = baseOffset + oldIdx * stride;
    buf.copy(outBuf, newIdx * elemSize, srcStart, srcStart + elemSize);
  }
  const newBvIdx = json.bufferViews.length;
  json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: outBuf.length, target: 34962 });
  bvBuffers.push(outBuf);

  const newAcc = {
    bufferView: newBvIdx,
    componentType: acc.componentType,
    count: uniqueVerts,
    type: acc.type,
  };
  if (acc.normalized) newAcc.normalized = true;
  if (acc.componentType === 5126 && acc.type === 'VEC3' && acc.min && acc.max) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < uniqueVerts; i += 1) {
      const x = outBuf.readFloatLE(i * 12);
      const y = outBuf.readFloatLE(i * 12 + 4);
      const z = outBuf.readFloatLE(i * 12 + 8);
      if (x < min[0]) min[0] = x;
      if (y < min[1]) min[1] = y;
      if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x;
      if (y > max[1]) max[1] = y;
      if (z > max[2]) max[2] = z;
    }
    newAcc.min = min;
    newAcc.max = max;
  }
  const newAccIdx = json.accessors.length;
  json.accessors.push(newAcc);
  return newAccIdx;
}

/**
 * Surgical GLB / VRM optimizer:
 * - Preserves 100% of VRM extensions (VRMC_vrm, VRMC_materials_mtoon, VRMC_springBone),
 *   skins, nodes, animations, and materials verbatim.
 * - Simplifies each mesh primitive with attribute-aware MeshoptSimplifier + vertex compaction.
 * - Resizes embedded images with sharp (color <= 1024, data <= 512).
 */
async function optimizeGlbBinarySurgical(relPath, options) {
  const absPath = path.join(MOBILE_ASSETS, relPath);
  const { json, bin, origSize } = parseGlb(absPath);
  const bvBuffers = (json.bufferViews || []).map((bv) =>
    Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)),
  );

  let trisBefore = 0;
  let trisAfter = 0;

  // Build node-order flat primitive index map so Tete's support.json meshInventory
  // aligns 1-to-1 with Three.js SkinnedMesh traversal order.
  const primFlatIndex = new Map();
  let flatCounter = 0;
  for (const node of json.nodes || []) {
    if (node.mesh == null) continue;
    const m = json.meshes?.[node.mesh];
    if (!m) continue;
    for (let pi = 0; pi < (m.primitives || []).length; pi += 1) {
      primFlatIndex.set(`${node.mesh}:${pi}`, flatCounter++);
    }
  }

  for (let mi = 0; mi < (json.meshes || []).length; mi += 1) {
    const mesh = json.meshes[mi];
    for (let pi = 0; pi < (mesh.primitives || []).length; pi += 1) {
      const prim = mesh.primitives[pi];
      if (prim.mode != null && prim.mode !== 4) continue;
      if (prim.targets && prim.targets.length > 0) continue;

      const posAccIdx = prim.attributes.POSITION;
      const posAcc = json.accessors[posAccIdx];
      const indices = readIndices(json, bvBuffers, prim.indices, posAcc.count);
      const primTris = Math.floor(indices.length / 3);
      trisBefore += primTris;

      const matName = prim.material != null ? json.materials?.[prim.material]?.name || '' : '';
      const flatIdx = primFlatIndex.get(`${mi}:${pi}`) ?? -1;
      const rule = options.getPrimitiveRule
        ? options.getPrimitiveRule({ meshName: mesh.name || '', matName, mi, pi, flatIdx, tris: primTris, verts: posAcc.count })
        : { ratio: options.ratio, error: options.error ?? 0.035, lockIndices: null, onRemap: null };

      if (!rule || rule.ratio >= 0.99 || primTris < 300) {
        trisAfter += primTris;
        continue;
      }

      const positions = readFloatArray(json, bvBuffers, posAccIdx);
      const normals = prim.attributes.NORMAL != null ? readFloatArray(json, bvBuffers, prim.attributes.NORMAL) : null;
      const uvs = prim.attributes.TEXCOORD_0 != null ? readFloatArray(json, bvBuffers, prim.attributes.TEXCOORD_0) : null;

      let attrStrideFloats = 0;
      const attrWeights = [];
      if (normals) {
        attrStrideFloats += 3;
        attrWeights.push(0.5, 0.5, 0.5);
      }
      if (uvs) {
        attrStrideFloats += 2;
        attrWeights.push(1.0, 1.0);
      }

      const flags = rule.flags ?? ['LockBorder'];
      let attrs = null;
      if (attrStrideFloats > 0) {
        attrs = new Float32Array(posAcc.count * attrStrideFloats);
        for (let v = 0; v < posAcc.count; v += 1) {
          let k = 0;
          if (normals) {
            attrs[v * attrStrideFloats + k++] = normals[v * 3];
            attrs[v * attrStrideFloats + k++] = normals[v * 3 + 1];
            attrs[v * attrStrideFloats + k++] = normals[v * 3 + 2];
          }
          if (uvs) {
            attrs[v * attrStrideFloats + k++] = uvs[v * 2];
            attrs[v * attrStrideFloats + k++] = uvs[v * 2 + 1];
          }
        }
      }

      let vertexLock = null;
      if (rule.lockIndices && rule.lockIndices.length > 0) {
        vertexLock = new Uint8Array(posAcc.count);
        for (const idx of rule.lockIndices) {
          if (idx >= 0 && idx < posAcc.count) vertexLock[idx] = 1;
        }
      }

      const runSimplify = (idxArray, ratio, minTris, err) => {
        const srcTris = Math.floor(idxArray.length / 3);
        const tgtCount = Math.max(minTris ?? 120, Math.round(srcTris * ratio)) * 3;
        if (attrs) {
          return MeshoptSimplifier.simplifyWithAttributes(
            idxArray,
            positions,
            3,
            attrs,
            attrStrideFloats,
            attrWeights,
            vertexLock,
            tgtCount,
            err ?? 0.035,
            flags,
          )[0];
        }
        return MeshoptSimplifier.simplify(idxArray, positions, 3, tgtCount, err ?? 0.035, flags)[0];
      };

      let simplifiedIndices;
      let splitMeta = null;
      if (rule.faceCut && Array.isArray(rule.faceCut) && rule.faceCut.length > 0) {
        // Split triangles into body vs opening-cut face so both simplify cleanly
        // with LockBorder along their seam, preserving exact faceCut semantics.
        const isCut = new Uint8Array(primTris);
        for (let c = 0; c < rule.faceCut.length; c += 2) {
          const start = rule.faceCut[c];
          const len = rule.faceCut[c + 1];
          for (let t = start; t < start + len && t < primTris; t += 1) isCut[t] = 1;
        }
        const bodyList = [];
        const faceList = [];
        for (let t = 0; t < primTris; t += 1) {
          const dst = isCut[t] ? faceList : bodyList;
          dst.push(indices[t * 3], indices[t * 3 + 1], indices[t * 3 + 2]);
        }
        const bodySimp = runSimplify(Uint32Array.from(bodyList), rule.ratio, rule.minTris ?? 120, rule.error);
        const faceSimp = runSimplify(Uint32Array.from(faceList), rule.ratio, 60, rule.error);
        simplifiedIndices = new Uint32Array(bodySimp.length + faceSimp.length);
        simplifiedIndices.set(bodySimp, 0);
        simplifiedIndices.set(faceSimp, bodySimp.length);
        splitMeta = {
          bodyTris: Math.floor(bodySimp.length / 3),
          faceTris: Math.floor(faceSimp.length / 3),
        };
      } else {
        simplifiedIndices = runSimplify(indices, rule.ratio, rule.minTris ?? 120, rule.error);
      }

      const newTris = Math.floor(simplifiedIndices.length / 3);
      if (newTris === 0 || newTris >= primTris) {
        trisAfter += primTris;
        continue;
      }

      // Compact vertex attributes using meshoptimizer remap
      const [remap, uniqueVerts] = MeshoptSimplifier.compactMesh(simplifiedIndices);
      for (const attrKey of Object.keys(prim.attributes)) {
        prim.attributes[attrKey] = compactAttributeBuffer(
          json,
          bvBuffers,
          prim.attributes[attrKey],
          remap,
          uniqueVerts,
        );
      }

      // Write new tightly packed index buffer (Uint16 if <= 65535 verts, else Uint32)
      const useU16 = uniqueVerts <= 65535;
      const idxBuf = useU16
        ? Buffer.from(Uint16Array.from(simplifiedIndices).buffer)
        : Buffer.from(simplifiedIndices.buffer, simplifiedIndices.byteOffset, simplifiedIndices.byteLength);
      const idxBvIdx = json.bufferViews.length;
      json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: idxBuf.length, target: 34963 });
      bvBuffers.push(idxBuf);

      const idxAccIdx = json.accessors.length;
      json.accessors.push({
        bufferView: idxBvIdx,
        componentType: useU16 ? 5123 : 5125,
        count: simplifiedIndices.length,
        type: 'SCALAR',
      });
      prim.indices = idxAccIdx;

      if (rule.onRemap) rule.onRemap(remap, uniqueVerts, simplifiedIndices.length, splitMeta);
      trisAfter += newTris;
    }
  }

  if (options.mutateJson) options.mutateJson(json);

  // Resize embedded images (color <= colorMax, data <= dataMax)
  const dataImages = classifyDataImages(json);
  const colorMax = options.colorMax ?? 1024;
  const dataMax = options.dataMax ?? 512;
  let texResized = 0;

  for (let ii = 0; ii < (json.images || []).length; ii += 1) {
    const img = json.images[ii];
    if (typeof img.bufferView !== 'number') continue;
    const raw = bvBuffers[img.bufferView];
    const meta = await sharp(raw).metadata();
    const maxDim = dataImages.has(ii) ? dataMax : colorMax;
    if ((meta.width || 0) <= maxDim && (meta.height || 0) <= maxDim) continue;

    let pipe = sharp(raw).resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true });
    const isWebp = img.mimeType === 'image/webp' || (json.extensionsUsed || []).includes('EXT_texture_webp');
    let outBuf;
    if (isWebp) {
      outBuf = await pipe.webp({ quality: dataImages.has(ii) ? 82 : 85 }).toBuffer();
      img.mimeType = 'image/webp';
    } else if (img.mimeType === 'image/jpeg') {
      outBuf = await pipe.jpeg({ quality: dataImages.has(ii) ? 82 : 85, mozjpeg: true }).toBuffer();
    } else {
      outBuf = await pipe.png({ compressionLevel: 9 }).toBuffer();
    }
    bvBuffers[img.bufferView] = outBuf;
    texResized += 1;
  }

  const finalSize = writeGlb(absPath, json, bvBuffers);
  console.log(
    `[surgical] ${relPath}: tris ${trisBefore} -> ${trisAfter} (${((1 - trisAfter / Math.max(1, trisBefore)) * 100).toFixed(1)}% cut) | ${(origSize / 1048576).toFixed(2)} -> ${(finalSize / 1048576).toFixed(2)} MB | texResized=${texResized}`,
  );
}

// Create shared NodeIO for meshopt-compressed standard GLBs
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

function countDocTris(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      tris += idx ? Math.floor(idx.getCount() / 3) : pos ? Math.floor(pos.getCount() / 3) : 0;
    }
  }
  return tris;
}

function countDocUv1Prims(doc) {
  let count = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getAttribute('TEXCOORD_1')) count += 1;
    }
  }
  return count;
}

function assertUv1Preserved(doc, expectedCount, label) {
  const actualCount = countDocUv1Prims(doc);
  if (actualCount !== expectedCount) {
    throw new Error(`${label}: TEXCOORD_1 primitive count changed (${expectedCount} -> ${actualCount})`);
  }
  if (actualCount === 0) return;
  const uv = [0, 0];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv1 = prim.getAttribute('TEXCOORD_1');
      if (!uv1) continue;
      for (let i = 0; i < uv1.getCount(); i++) {
        uv1.getElement(i, uv);
        if (!Number.isFinite(uv[0]) || !Number.isFinite(uv[1]) || uv[0] < -0.001 || uv[0] > 1.001 || uv[1] < -0.001 || uv[1] > 1.001) {
          throw new Error(`${label}: corrupted TEXCOORD_1 coordinate (${uv[0]}, ${uv[1]}) at vertex ${i}`);
        }
      }
    }
  }
}

async function resizeDocTextures(doc, colorMax, dataMax) {
  const dataTextures = new Set();
  for (const mat of doc.getRoot().listMaterials()) {
    for (const t of [mat.getNormalTexture(), mat.getMetallicRoughnessTexture(), mat.getOcclusionTexture()]) {
      if (t) dataTextures.add(t);
    }
  }
  let resized = 0;
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img) continue;
    const meta = await sharp(img).metadata();
    const maxDim = dataTextures.has(tex) ? dataMax : colorMax;
    if ((meta.width || 0) <= maxDim && (meta.height || 0) <= maxDim) continue;
    const mime = tex.getMimeType();
    let pipe = sharp(img).resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true });
    let outBuf;
    if (mime === 'image/webp') {
      outBuf = await pipe.webp({ quality: dataTextures.has(tex) ? 82 : 85 }).toBuffer();
    } else if (mime === 'image/jpeg') {
      outBuf = await pipe.jpeg({ quality: dataTextures.has(tex) ? 82 : 85, mozjpeg: true }).toBuffer();
    } else {
      outBuf = await pipe.png({ compressionLevel: 9 }).toBuffer();
    }
    tex.setImage(new Uint8Array(outBuf));
    resized += 1;
  }
  return resized;
}

async function optimizeGltfTransform(
  relPath,
  { ratio, error, lockBorder = true, colorMax = 0, dataMax = 0, keepMeshopt = true, skipPrune = false },
) {
  const absPath = path.join(MOBILE_ASSETS, relPath);
  const origSize = fs.statSync(absPath).size;
  const doc = await io.read(absPath);
  const trisBefore = countDocTris(doc);
  const skinsBefore = doc.getRoot().listSkins().length;

  let texResized = 0;
  if (colorMax > 0) {
    texResized = await resizeDocTextures(doc, colorMax, dataMax || 512);
  }

  if (ratio != null && ratio < 0.99) {
    const ops = [weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder })];
    if (!skipPrune && skinsBefore === 0) ops.push(prune());
    await doc.transform(...ops);
  }

  // Skip write if nothing actually changed
  const trisAfter = countDocTris(doc);
  if (trisAfter === trisBefore && texResized === 0) {
    return;
  }

  if (keepMeshopt) {
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  }

  const skinsAfter = doc.getRoot().listSkins().length;
  if (skinsAfter !== skinsBefore) {
    throw new Error(`Skin count changed for ${relPath}: ${skinsBefore} -> ${skinsAfter}`);
  }

  await io.write(absPath, doc);
  const finalSize = fs.statSync(absPath).size;
  console.log(
    `[gltf-tx] ${relPath}: tris ${trisBefore} -> ${trisAfter} (${((1 - trisAfter / Math.max(1, trisBefore)) * 100).toFixed(1)}% cut) | ${(origSize / 1048576).toFixed(2)} -> ${(finalSize / 1048576).toFixed(2)} MB | texResized=${texResized}`,
  );
}

async function resizeLooseTexture(relPath, maxDim, quality = 85) {
  const absPath = path.join(MOBILE_ASSETS, relPath);
  if (!fs.existsSync(absPath)) return;
  const inputBuf = fs.readFileSync(absPath);
  const origSize = inputBuf.length;
  const meta = await sharp(inputBuf).metadata();
  if ((meta.width || 0) <= maxDim && (meta.height || 0) <= maxDim) return;

  const ext = path.extname(absPath).toLowerCase();
  let pipe = sharp(inputBuf).resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true });
  let buf;
  if (ext === '.webp') buf = await pipe.webp({ quality }).toBuffer();
  else if (ext === '.jpg' || ext === '.jpeg') buf = await pipe.jpeg({ quality, mozjpeg: true }).toBuffer();
  else buf = await pipe.png({ compressionLevel: 9 }).toBuffer();

  fs.writeFileSync(absPath, buf);
  console.log(
    `[texture] ${relPath}: ${meta.width}x${meta.height} -> <=${maxDim} | ${(origSize / 1024).toFixed(0)} -> ${(buf.length / 1024).toFixed(0)} KB`,
  );
}

async function optimizeHallsGlb() {
  const relPath = 'architecture/halls.glb';
  const absPath = path.join(MOBILE_ASSETS, relPath);
  const origSize = fs.statSync(absPath).size;
  const docClean = await io.read(absPath);
  const trisBefore = countDocTris(docClean);

  // 1. Pre-strip old opening vending machine triangles from NativeHallMobile
  //    (mirrors src/render/opening-vending.ts OLD_CLUSTER verbatim), THEN
  //    pre-strip the 113-tri .046 connector coffee machine fragment in both halls.
  const OLD_CLUSTER = [
    {
      material: 'MI_NRMAC_ATLAS_000SC2',
      triangleCount: 225949,
      ranges: [
        [33530, 33542],
        [35292, 35316],
        [76796, 76808],
        [90032, 91354],
        [189845, 189857],
        [193535, 193547],
      ],
    },
    { material: 'MI_Emission_ATLAS_000SC2', triangleCount: 1907, ranges: [[742, 885]] },
    { material: 'MI_Decal_ATLAS_000SC2', triangleCount: 3292, ranges: [[880, 932]] },
  ];

  let patchedPrims = 0;
  for (const node of docClean.getRoot().listNodes()) {
    const name = node.getName();
    const mesh = node.getMesh();
    if (!mesh) continue;

    if (name === 'NativeHallMobile') {
      for (const spec of OLD_CLUSTER) {
        for (const prim of mesh.listPrimitives()) {
          if (prim.getMaterial()?.getName() !== spec.material) continue;
          const idxAcc = prim.getIndices();
          if (!idxAcc || idxAcc.getCount() !== spec.triangleCount * 3) continue;
          const src = idxAcc.getArray();
          const removed = spec.ranges.reduce((s, [a, b]) => s + (b - a) * 3, 0);
          const kept = new Uint32Array(src.length - removed);
          let r = 0;
          let w = 0;
          for (const [start, end] of spec.ranges) {
            const slice = src.subarray(r, start * 3);
            kept.set(slice, w);
            r = end * 3;
            w += slice.length;
          }
          kept.set(src.subarray(r), w);
          idxAcc.setArray(kept);
          patchedPrims += 1;
        }
      }
      node.setExtras({ ...(node.getExtras() || {}), openingVendingStripped: true });
    }

    if (name === 'NativeHallMobile' || name === 'NativeHallMatched') {
      const m = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMaterial()?.getName() !== 'MI_Emission_ATLAS_000SC2') continue;
        const idxAcc = prim.getIndices();
        const posAcc = prim.getAttribute('POSITION');
        if (!idxAcc || !posAcc) continue;
        const idxArr = idxAcc.getArray();
        const posArr = posAcc.getArray();
        const inside = (v) => {
          const lx = posArr[v * 3];
          const ly = posArr[v * 3 + 1];
          const lz = posArr[v * 3 + 2];
          const wx = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
          const wy = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
          const wz = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
          return (
            wx >= -27.53 && wx <= -26.45 &&
            wy >= -0.01 && wy <= 2.42 &&
            wz >= -10.285 && wz <= -9.13
          );
        };
        const drop = new Set();
        for (let o = 0; o < idxArr.length; o += 3) {
          if (inside(idxArr[o]) && inside(idxArr[o + 1]) && inside(idxArr[o + 2])) drop.add(o);
        }
        if (drop.size === 113) {
          const kept = new Uint32Array(idxArr.length - drop.size * 3);
          let w = 0;
          for (let o = 0; o < idxArr.length; o += 3) {
            if (drop.has(o)) continue;
            kept[w++] = idxArr[o];
            kept[w++] = idxArr[o + 1];
            kept[w++] = idxArr[o + 2];
          }
          idxAcc.setArray(kept);
        }
      }
    }
  }
  if (patchedPrims !== OLD_CLUSTER.length) {
    throw new Error(`halls.glb pre-strip mismatch: patchedPrims=${patchedPrims}/${OLD_CLUSTER.length}`);
  }

  await docClean.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.62, error: 0.008, lockBorder: true }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  await io.write(absPath, docClean);
  const trisAfter = countDocTris(docClean);
  const finalSize = fs.statSync(absPath).size;
  console.log(
    `[gltf-tx] ${relPath}: tris ${trisBefore} -> ${trisAfter} (${((1 - trisAfter / Math.max(1, trisBefore)) * 100).toFixed(1)}% cut) | ${(origSize / 1048576).toFixed(2)} -> ${(finalSize / 1048576).toFixed(2)} MB | preStrippedVending=true`,
  );
}

async function main() {
  // ---------------------------------------------------------------------------
  // 1. Main Characters (VRM): Balanced ~20k-28k tris + 1024 color / 512 data WebP
  // ---------------------------------------------------------------------------

  // Nannan VRM: protect exact rim vertices referenced by fit.json & selected-tongue/hood-fit.json,
  // remap their vertex indices in dist-mobile's JSONs, and collapse hidden Material_head (69.8k tris!).
  const fitPath = path.join(MOBILE_ASSETS, 'characters', 'nannan', 'refined-face-v3', 'fit.json');
  const hoodFitPath = path.join(MOBILE_ASSETS, 'characters', 'nannan', 'selected-tongue', 'hood-fit.json');
  const fitJson = JSON.parse(fs.readFileSync(fitPath, 'utf8'));
  const hoodFitJson = JSON.parse(fs.readFileSync(hoodFitPath, 'utf8'));
  const nannanLocked = Array.from(
    new Set([...fitJson.hoodDeltas.map((d) => d.index), ...hoodFitJson.hoodDeltas.map((d) => d.index)]),
  );

  await optimizeGlbBinarySurgical('characters/nannan/avatar.vrm', {
    colorMax: 1024,
    dataMax: 512,
    getPrimitiveRule({ matName }) {
      if (matName === 'Material_head') {
        // Hidden at runtime (object.visible = false in nannan-refined-face.ts) — collapse to tiny stub
        return { ratio: 0.005, minTris: 120, error: 0.25, flags: [] };
      }
      if (matName === 'MAT_Refinement_NeutralClay.002') {
        // Visible hood: lock rim vertices and remap fit.json / hood-fit.json indices cleanly
        return {
          ratio: 0.42,
          error: 0.03,
          lockIndices: nannanLocked,
          onRemap(remap) {
            const remapDeltas = (deltas) => {
              const out = [];
              for (const d of deltas) {
                if (d.index < remap.length && remap[d.index] !== 0xffffffff) {
                  out.push({ ...d, index: remap[d.index] });
                }
              }
              return out;
            };
            fitJson.hoodDeltas = remapDeltas(fitJson.hoodDeltas);
            hoodFitJson.hoodDeltas = remapDeltas(hoodFitJson.hoodDeltas);
            fs.writeFileSync(fitPath, JSON.stringify(fitJson));
            fs.writeFileSync(hoodFitPath, JSON.stringify(hoodFitJson));
          },
        };
      }
      // Body upper/lower (~20.3k -> ~9k)
      return { ratio: 0.45, error: 0.035 };
    },
  });

  // Lulu VRM (93.2k -> ~24k)
  await optimizeGlbBinarySurgical('characters/lulu/avatar.vrm', {
    ratio: 0.26,
    error: 0.035,
    colorMax: 1024,
    dataMax: 512,
  });

  // Tete VRM (96.2k -> ~26k) + remap support.json meshInventory, support vertices & SHA-256
  const teteSupportPath = path.join(MOBILE_ASSETS, 'characters', 'tete', 'support.json');
  const teteSupport = JSON.parse(fs.readFileSync(teteSupportPath, 'utf8'));
  const teteRemaps = new Map();

  await optimizeGlbBinarySurgical('characters/tete/avatar.vrm', {
    colorMax: 1024,
    dataMax: 512,
    getPrimitiveRule({ flatIdx }) {
      return {
        ratio: 0.21,
        error: 0.04,
        onRemap(remap, uniqueVerts) {
          if (flatIdx >= 0 && teteSupport.meshInventory[flatIdx]) {
            teteSupport.meshInventory[flatIdx].vertices = uniqueVerts;
            teteRemaps.set(flatIdx, remap);
          }
        },
      };
    },
  });

  // Remap Tete support foot points, spatially downsample to <= 48 lowest sole vertices
  // (preserves exact foot-grounding minY while cutting per-frame JS skinning ~50x),
  // and stamp exact new SHA-256 of compressed avatar.vrm.
  const remappedSupport = [];
  for (const s of teteSupport.support) {
    const remap = teteRemaps.get(s.meshIndex);
    if (!remap) {
      remappedSupport.push(s);
    } else if (s.vertex < remap.length && remap[s.vertex] !== 0xffffffff) {
      remappedSupport.push({ ...s, vertex: remap[s.vertex] });
    }
  }
  remappedSupport.sort((a, b) => (a.y ?? 0) - (b.y ?? 0));
  const lowestY = remappedSupport[0]?.y ?? 0;
  // Keep up to 48 well-distributed lowest sole points across both feet (strided across lowest band)
  const lowestBand = remappedSupport.filter((s) => (s.y ?? 0) <= lowestY + 0.03);
  const pool = lowestBand.length >= 48 ? lowestBand : remappedSupport;
  const maxSupport = 48;
  let compactSupport = pool;
  if (pool.length > maxSupport) {
    compactSupport = [];
    const step = pool.length / maxSupport;
    for (let k = 0; k < maxSupport; k += 1) {
      compactSupport.push(pool[Math.floor(k * step)]);
    }
  }
  teteSupport.support = compactSupport;
  const teteVrmBytes = fs.readFileSync(path.join(MOBILE_ASSETS, 'characters', 'tete', 'avatar.vrm'));
  teteSupport.sourceVrmSha256 = crypto.createHash('sha256').update(teteVrmBytes).digest('hex');
  fs.writeFileSync(teteSupportPath, JSON.stringify(teteSupport));
  console.log(
    `[support] characters/tete/support.json remapped & compacted: ${remappedSupport.length} -> ${teteSupport.support.length} foot vertices, sha256=${teteSupport.sourceVrmSha256.slice(0, 12)}…`,
  );

  // ---------------------------------------------------------------------------
  // 2. Pursuer Jifeng & Opening Luna (Answer 5A)
  // ---------------------------------------------------------------------------
  // Read Jifeng opening happy-face cut ranges first so jifeng.glb preserves exact cut seam!
  const jifengHappyPath = path.join(MOBILE_ASSETS, 'pursuer', 'jifeng-opening-happy.glb');
  const happyParsed = parseGlb(jifengHappyPath);
  const happyNode = happyParsed.json.nodes?.find((n) => n.name === 'SM_Jifeng_OpeningHappyFace');
  const origFaceCut = happyNode?.extras?.faceCut;
  let updatedJifengMeta = null;

  // Jifeng (94.5k -> ~25k, same balanced tier as main characters)
  await optimizeGlbBinarySurgical('pursuer/jifeng.glb', {
    colorMax: 1024,
    dataMax: 512,
    getPrimitiveRule() {
      return {
        ratio: 0.26,
        error: 0.035,
        faceCut: origFaceCut,
        onRemap(_remap, uniqueVerts, newIndexCount, splitMeta) {
          if (splitMeta) {
            updatedJifengMeta = {
              sourceVertexCount: uniqueVerts,
              sourceIndexCount: newIndexCount,
              faceCut: [splitMeta.bodyTris, splitMeta.faceTris],
            };
          }
        },
      };
    },
  });

  await optimizeGlbBinarySurgical('pursuer/jifeng-opening-happy.glb', {
    ratio: 0.30,
    error: 0.035,
    colorMax: 1024,
    dataMax: 512,
    mutateJson(json) {
      if (!updatedJifengMeta) return;
      const node = json.nodes?.find((n) => n.name === 'SM_Jifeng_OpeningHappyFace');
      if (node?.extras) {
        node.extras.sourceVertexCount = updatedJifengMeta.sourceVertexCount;
        node.extras.sourceIndexCount = updatedJifengMeta.sourceIndexCount;
        node.extras.faceCut = updatedJifengMeta.faceCut;
      }
    },
  });
  // Luna opening (49k -> ~14k, appears briefly in shot 1; preserve both procedural skins!)
  await optimizeGltfTransform('characters/luna/opening.glb', {
    ratio: 0.28,
    error: 0.035,
    colorMax: 1024,
    dataMax: 512,
    keepMeshopt: false,
    skipPrune: true,
  });

  // ---------------------------------------------------------------------------
  // 3. Character Face Overlays (Answer 4B) & Rage Hands (Answer 6A)
  // ---------------------------------------------------------------------------
  await optimizeGltfTransform('characters/nannan/refined-face-v3/face.glb', {
    ratio: 0.24,
    error: 0.035,
    keepMeshopt: true,
  });
  await optimizeGltfTransform('characters/nannan/selected-tongue/face.glb', {
    ratio: 0.24,
    error: 0.045,
    keepMeshopt: true,
  });
  for (const id of ['nannan', 'lulu', 'tete']) {
    await optimizeGltfTransform(`characters/${id}/glare-face/face.glb`, {
      ratio: 0.26,
      error: 0.045,
      keepMeshopt: true,
    });
    await optimizeGltfTransform(`characters/${id}/rage-hand/hand.glb`, {
      ratio: 0.28,
      error: 0.035,
      keepMeshopt: true,
    });
  }

  // Resize loose character face & rage-hand textures (Answer 7A: 1024 color / 512 data)
  const looseColor = [
    'characters/nannan/refined-face-v3/basecolor.jpg',
    'characters/nannan/selected-tongue/basecolor.jpg',
    'characters/nannan/glare-face/basecolor.jpg',
    'characters/lulu/glare-face/basecolor.jpg',
    'characters/tete/glare-face/basecolor.jpg',
    'characters/nannan/rage-hand/basecolor.jpg',
    'characters/lulu/rage-hand/basecolor.jpg',
    'characters/tete/rage-hand/basecolor.jpg',
  ];
  const looseData = [
    'characters/nannan/rage-hand/normal.jpg',
    'characters/nannan/rage-hand/roughness.jpg',
    'characters/lulu/rage-hand/normal.jpg',
    'characters/lulu/rage-hand/roughness.jpg',
    'characters/tete/rage-hand/normal.jpg',
    'characters/tete/rage-hand/roughness.jpg',
  ];
  for (const p of looseColor) await resizeLooseTexture(p, 1024, 85);
  for (const p of looseData) await resizeLooseTexture(p, 512, 82);

  // ---------------------------------------------------------------------------
  // 4. Props / Obstacles / Collectibles & Fidelity Textures (Answer 8B)
  //    Also decimate the 3 ultra-heavy hand-held lobby/select props (31k-45k tris each!)
  //    that otherwise add >100k tris per frame in Lobby and Select turntables.
  // ---------------------------------------------------------------------------
  const HEAVY_LOBBY_PROPS = new Map([
    ['props/lulu-incendiary.glb', 0.24],
    ['props/lulu-launcher.glb', 0.25],
    ['props/nannan-launcher.glb', 0.25],
  ]);
  for (const folder of ['props', 'obstacles', 'collectibles']) {
    const dir = path.join(MOBILE_ASSETS, folder);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.glb')) continue;
      const rel = `${folder}/${f}`;
      const abs = path.join(MOBILE_ASSETS, rel);
      const { json } = parseGlb(abs);
      const propRatio = HEAVY_LOBBY_PROPS.get(rel) ?? 1.0;
      if (propRatio >= 0.99 && (!json.images || json.images.length === 0)) continue;
      const hasMeshopt = (json.extensionsUsed || []).includes('EXT_meshopt_compression');
      if (hasMeshopt) {
        await optimizeGltfTransform(rel, {
          ratio: propRatio,
          error: propRatio < 0.99 ? 0.035 : 0,
          colorMax: 1024,
          dataMax: 512,
          keepMeshopt: true,
        });
      } else {
        await optimizeGlbBinarySurgical(rel, { ratio: propRatio, colorMax: 1024, dataMax: 512 });
      }
    }
  }
  for (const folder of ['fidelity/characters/textures', 'fidelity/obstacles/textures']) {
    const dir = path.join(MOBILE_ASSETS, folder);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (/\.(webp|png|jpe?g)$/i.test(f)) {
        await resizeLooseTexture(`${folder}/${f}`, 1024, 85);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Architecture: Silhouette-preserving light decimation (~60-65% tris, Answer 9B)
  //    Pre-strip opening vending machine & .046 connector fragment BEFORE decimating halls.glb,
  //    and mark NativeHallMobile extras.openingVendingStripped = true so opening-vending.ts
  //    attaches lobby-vending-cluster.glb cleanly. Scene textures & lighting 100% untouched!
  // ---------------------------------------------------------------------------
  await optimizeHallsGlb();
  await optimizeGltfTransform('architecture/corridor.glb', {
    ratio: 0.62,
    error: 0.008,
    lockBorder: true,
    colorMax: 0,
    keepMeshopt: true,
  });
  await optimizeGltfTransform('architecture/original-approaches.glb', {
    ratio: 0.62,
    error: 0.008,
    lockBorder: true,
    colorMax: 0,
    keepMeshopt: true,
  });
  // architecture/lobby-vending-cluster.glb is already a handcrafted low-poly asset (10.4k tris,
  // 1024 WebP + meshopt in public/assets), so skip secondary decimation to preserve silhouette.

  // Final total size summary
  let totalBytes = 0;
  let totalFiles = 0;
  const walk = (p) => {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const a = path.join(p, e.name);
      if (e.isDirectory()) walk(a);
      else {
        totalBytes += fs.statSync(a).size;
        totalFiles += 1;
      }
    }
  };
  walk(path.join(ROOT, 'dist-mobile'));
  console.log(`\nOptimized dist-mobile complete: ${totalFiles} files, ${(totalBytes / 1048576).toFixed(2)} MB.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
