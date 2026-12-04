import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const SRC_PATH = path.join(ROOT, 'assets-src', 'collapse-bakes.json');
const OUT_PATH = path.join(ROOT, 'public', 'assets', 'fidelity', 'obstacles', 'collapse-bakes.bin');

const MAGIC = 'DKCB';
const VERSION = 1;
const EXPECTED_PREFAB = 'Assets/Art/Obstacles/DarkCrateStack/DarkCratePhysics.prefab';
const EXPECTED_LANE_PAIRS = [[0, 1], [2, 1], [1, 0], [1, 2]];
const QUAT_MAX_COMP = Math.SQRT1_2;

function align4(n) {
  return (n + 3) & ~3;
}

function decodeBase64Float32(encoded) {
  const buf = Buffer.from(encoded, 'base64');
  if (buf.byteLength % 4 !== 0) {
    throw new Error(`Invalid base64 Float32 byteLength: ${buf.byteLength}`);
  }
  const aligned = new Uint8Array(buf.byteLength);
  aligned.set(buf);
  return new Float32Array(aligned.buffer);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function bumpFloat32Up(value) {
  const f32 = new Float32Array(1);
  f32[0] = value;
  const i32 = new Int32Array(f32.buffer);
  if (f32[0] >= 0) i32[0] += 1;
  else i32[0] -= 1;
  return f32[0];
}

function main() {
  const srcBuf = fs.readFileSync(SRC_PATH);
  const srcGz = zlib.gzipSync(srcBuf, { level: 9 });
  const payload = JSON.parse(srcBuf.toString('utf8'));

  if (payload.schemaVersion !== 1 || payload.defaultPhysicsSimulated !== false || payload.fixedStepRestored !== true) {
    throw new Error('Original collapse bake provenance/cleanup check failed.');
  }
  if (payload.sourcePrefab !== EXPECTED_PREFAB) {
    throw new Error(`Unexpected sourcePrefab: ${payload.sourcePrefab}`);
  }
  if (!Array.isArray(payload.clips) || payload.clips.length !== 12) {
    throw new Error(`Expected 12 clips, got ${payload.clips?.length}`);
  }

  const seenKeys = new Set();
  const clipMetas = [];
  const clipBuffers = [];
  let payloadByteOffset = 0;
  let totalFrames = 0;

  for (const clip of payload.clips) {
    const key = `${clip.sourceLane}:${clip.targetLane}:${clip.style}`;
    seenKeys.add(key);

    if (!Array.isArray(clip.bodies) || clip.bodies.length !== 3 || !Array.isArray(clip.colliders) || clip.colliders.length !== 3) {
      throw new Error(`${clip.id}: expected 3 bodies and 3 colliders.`);
    }
    if (!clip.isJumpable || typeof clip.jumpableAt !== 'number' || clip.jumpableAt < 0) {
      throw new Error(`${clip.id}: invalid jumpable metadata.`);
    }
    if (!Array.isArray(clip.jumpableFrames) || clip.jumpableFrames.length !== clip.frameCount) {
      throw new Error(`${clip.id}: jumpableFrames length mismatch.`);
    }
    const jumpableFrameIndex = clip.jumpableFrames.indexOf(1);
    if (jumpableFrameIndex < 0) {
      throw new Error(`${clip.id}: no jumpable frame found.`);
    }
    for (let f = 0; f < clip.frameCount; f++) {
      const expected = f >= jumpableFrameIndex ? 1 : 0;
      if (clip.jumpableFrames[f] !== expected) {
        throw new Error(`${clip.id}: jumpableFrames[${f}] = ${clip.jumpableFrames[f]}, expected ${expected}.`);
      }
    }

    const poses = decodeBase64Float32(clip.poses);
    const aabbs = decodeBase64Float32(clip.aabbs);
    const bodyCount = clip.bodies.length;
    const colliderCount = clip.colliders.length;
    const nBodies = clip.frameCount * bodyCount;
    const nCols = clip.frameCount * colliderCount;
    totalFrames += clip.frameCount;

    if (poses.length !== nBodies * 10 || aabbs.length !== nCols * 6) {
      throw new Error(`${clip.id}: invalid decoded pose/aabb array length.`);
    }

    const posMin = [Infinity, Infinity, Infinity];
    const posMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nBodies; i++) {
      const o = i * 10;
      if (poses[o + 7] !== 1 || poses[o + 8] !== 1 || poses[o + 9] !== 1) {
        throw new Error(
          `${clip.id}: non-unit localScale at entry ${i}: [${poses[o + 7]}, ${poses[o + 8]}, ${poses[o + 9]}]`,
        );
      }
      for (let k = 0; k < 3; k++) {
        if (poses[o + k] < posMin[k]) posMin[k] = poses[o + k];
        if (poses[o + k] > posMax[k]) posMax[k] = poses[o + k];
      }
    }

    const aabbMin = [Infinity, Infinity, Infinity];
    const aabbMax = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nCols; i++) {
      const o = i * 6;
      for (let k = 0; k < 3; k++) {
        if (aabbs[o + k] < aabbMin[k]) aabbMin[k] = aabbs[o + k];
        if (aabbs[o + k + 3] > aabbMax[k]) aabbMax[k] = aabbs[o + k + 3];
      }
    }

    // Ensure Float32 reconstruction at q=65535 never falls short of aabbMax due to Float64 subtraction rounding.
    for (let k = 0; k < 3; k++) {
      while (Math.fround(aabbMin[k] + (aabbMax[k] - aabbMin[k])) < aabbMax[k]) {
        aabbMax[k] = bumpFloat32Up(aabbMax[k]);
      }
    }

    const posQuant = new Uint16Array(nBodies * 3);
    const quatIndices = new Uint8Array(nBodies);
    const quatComps = new Int16Array(nBodies * 3);
    const aabbQuant = new Uint16Array(nCols * 6);

    for (let i = 0; i < nBodies; i++) {
      const o = i * 10;
      for (let k = 0; k < 3; k++) {
        const span = posMax[k] - posMin[k];
        posQuant[i * 3 + k] = span > 0
          ? clamp(Math.round(((poses[o + k] - posMin[k]) / span) * 65535), 0, 65535)
          : 0;
      }

      let qx = poses[o + 3];
      let qy = poses[o + 4];
      let qz = poses[o + 5];
      let qw = poses[o + 6];
      const qLen = Math.hypot(qx, qy, qz, qw) || 1;
      qx /= qLen;
      qy /= qLen;
      qz /= qLen;
      qw /= qLen;

      const qa = [qx, qy, qz, qw];
      let largestIndex = 0;
      for (let k = 1; k < 4; k++) {
        if (Math.abs(qa[k]) > Math.abs(qa[largestIndex])) largestIndex = k;
      }
      if (qa[largestIndex] < 0) {
        qa[0] = -qa[0];
        qa[1] = -qa[1];
        qa[2] = -qa[2];
        qa[3] = -qa[3];
      }
      quatIndices[i] = largestIndex;
      let dst = 0;
      for (let k = 0; k < 4; k++) {
        if (k === largestIndex) continue;
        const normalized = clamp(qa[k] / QUAT_MAX_COMP, -1, 1);
        quatComps[i * 3 + dst] = clamp(Math.round(normalized * 32767), -32767, 32767);
        dst++;
      }
    }

    for (let i = 0; i < nCols; i++) {
      const o = i * 6;
      for (let k = 0; k < 3; k++) {
        const span = aabbMax[k] - aabbMin[k];
        const origMin = aabbs[o + k];
        const origMax = aabbs[o + k + 3];
        if (span <= 0) {
          aabbQuant[i * 6 + k] = 0;
          aabbQuant[i * 6 + k + 3] = 0;
          continue;
        }
        let qMin = clamp(Math.floor(((origMin - aabbMin[k]) / span) * 65535), 0, 65535);
        while (qMin > 0 && Math.fround(aabbMin[k] + (qMin / 65535) * span) > origMin) {
          qMin--;
        }
        let qMax = clamp(Math.ceil(((origMax - aabbMin[k]) / span) * 65535), 0, 65535);
        while (qMax < 65535 && Math.fround(aabbMin[k] + (qMax / 65535) * span) < origMax) {
          qMax++;
        }
        aabbQuant[i * 6 + k] = qMin;
        aabbQuant[i * 6 + k + 3] = qMax;
      }
    }

    const positionsOffset = align4(payloadByteOffset);
    const quatIndicesOffset = align4(positionsOffset + posQuant.byteLength);
    const quatComponentsOffset = align4(quatIndicesOffset + quatIndices.byteLength);
    const aabbsOffset = align4(quatComponentsOffset + quatComps.byteLength);
    payloadByteOffset = align4(aabbsOffset + aabbQuant.byteLength);

    clipMetas.push({
      id: clip.id,
      sourceLane: clip.sourceLane,
      targetLane: clip.targetLane,
      style: clip.style,
      sampleRate: clip.sampleRate,
      frameCount: clip.frameCount,
      duration: clip.duration,
      isJumpable: clip.isJumpable,
      jumpableAt: clip.jumpableAt,
      jumpableFrameIndex,
      finalMaximumColliderY: clip.finalMaximumColliderY,
      bodies: clip.bodies.map((b) => ({
        node: b.node,
        path: b.path,
        mass: b.mass,
        drag: b.drag,
        angularDrag: b.angularDrag,
        centerOfMass: b.centerOfMass,
        inertiaTensor: b.inertiaTensor,
        inertiaTensorRotation: b.inertiaTensorRotation,
      })),
      colliders: clip.colliders.map((c) => ({
        node: c.node,
        path: c.path,
        body: c.body,
        type: c.type,
        convex: c.convex,
        sourceMesh: c.sourceMesh,
      })),
      posMin,
      posMax,
      aabbMin,
      aabbMax,
      positionsOffset,
      quatIndicesOffset,
      quatComponentsOffset,
      aabbsOffset,
    });
    clipBuffers.push({ posQuant, quatIndices, quatComps, aabbQuant });
  }

  for (const [s, t] of EXPECTED_LANE_PAIRS) {
    for (let style = 0; style < 3; style++) {
      if (!seenKeys.has(`${s}:${t}:${style}`)) {
        throw new Error(`Missing required clip ${s}->${t} style ${style}`);
      }
    }
  }

  const headerObj = {
    schemaVersion: payload.schemaVersion,
    sourcePrefab: payload.sourcePrefab,
    defaultPhysicsSimulated: payload.defaultPhysicsSimulated,
    fixedStepRestored: payload.fixedStepRestored,
    clips: clipMetas,
  };
  const headerJsonBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');
  const headerPaddedBytes = align4(headerJsonBuf.length);
  const payloadBase = 12 + headerPaddedBytes;
  const totalBytes = payloadBase + payloadByteOffset;

  const outBuf = Buffer.alloc(totalBytes);
  outBuf.write(MAGIC, 0, 4, 'ascii');
  outBuf.writeUInt32LE(VERSION, 4);
  outBuf.writeUInt32LE(headerJsonBuf.length, 8);
  headerJsonBuf.copy(outBuf, 12);

  for (let ci = 0; ci < clipMetas.length; ci++) {
    const meta = clipMetas[ci];
    const bufs = clipBuffers[ci];
    let pOff = payloadBase + meta.positionsOffset;
    for (let i = 0; i < bufs.posQuant.length; i++, pOff += 2) {
      outBuf.writeUInt16LE(bufs.posQuant[i], pOff);
    }
    let idxOff = payloadBase + meta.quatIndicesOffset;
    for (let i = 0; i < bufs.quatIndices.length; i++, idxOff += 1) {
      outBuf[idxOff] = bufs.quatIndices[i];
    }
    let qcOff = payloadBase + meta.quatComponentsOffset;
    for (let i = 0; i < bufs.quatComps.length; i++, qcOff += 2) {
      outBuf.writeInt16LE(bufs.quatComps[i], qcOff);
    }
    let aOff = payloadBase + meta.aabbsOffset;
    for (let i = 0; i < bufs.aabbQuant.length; i++, aOff += 2) {
      outBuf.writeUInt16LE(bufs.aabbQuant[i], aOff);
    }
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, outBuf);
  const outGz = zlib.gzipSync(outBuf, { level: 9 });

  console.log(
    `[pack-collapse-bakes] Packed ${clipMetas.length} clips (${totalFrames} frames) -> ${path.relative(ROOT, OUT_PATH)}`,
  );
  console.log(
    `  JSON: ${srcBuf.length} B raw (${srcGz.length} B gzip) | BIN: ${outBuf.length} B raw (${outGz.length} B gzip)`,
  );
  console.log(
    `  Savings: raw -${((1 - outBuf.length / srcBuf.length) * 100).toFixed(2)}%, gzip -${((1 - outGz.length / srcGz.length) * 100).toFixed(2)}%`,
  );
}

main();
