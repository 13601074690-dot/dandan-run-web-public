import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import zlib from 'node:zlib';

const ROOT = process.cwd();
const SRC_PATH = path.join(ROOT, 'assets-src', 'collapse-bakes.json');
const BIN_PATH = path.join(ROOT, 'public', 'assets', 'fidelity', 'obstacles', 'collapse-bakes.bin');

const QUAT_MAX_COMP = Math.SQRT1_2;
const EXPECTED_PREFAB = 'Assets/Art/Obstacles/DarkCrateStack/DarkCratePhysics.prefab';
const EXPECTED_LANE_PAIRS = [[0, 1], [2, 1], [1, 0], [1, 2]];

function decodeBase64Float32Json(encoded) {
  // Match browser decode() path in original native-collapse-bakes.ts for apples-to-apples decode timing.
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

function decodeJsonPayload(jsonText) {
  const payload = JSON.parse(jsonText);
  const clips = new Map();
  for (const input of payload.clips) {
    clips.set(`${input.sourceLane}:${input.targetLane}:${input.style}`, {
      ...input,
      poses: decodeBase64Float32Json(input.poses),
      aabbs: decodeBase64Float32Json(input.aabbs),
    });
  }
  return { payload, clips };
}

function decodeBinaryPayload(arrayBuffer) {
  assert.ok(arrayBuffer.byteLength >= 12, 'Binary header truncated');
  const view = new DataView(arrayBuffer);
  const magic = String.fromCharCode(
    view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3),
  );
  assert.equal(magic, 'DKCB', `Unexpected magic: ${magic}`);
  const version = view.getUint32(4, true);
  assert.equal(version, 1, `Unexpected version: ${version}`);
  const headerLength = view.getUint32(8, true);
  const payloadBase = 12 + ((headerLength + 3) & ~3);
  assert.ok(headerLength > 0 && payloadBase <= arrayBuffer.byteLength, 'Invalid header length');

  const headerJson = new TextDecoder().decode(new Uint8Array(arrayBuffer, 12, headerLength));
  const payload = JSON.parse(headerJson);
  const clips = new Map();

  for (const input of payload.clips) {
    const bodyCount = input.bodies.length;
    const colliderCount = input.colliders.length;
    const nBodies = input.frameCount * bodyCount;
    const nCols = input.frameCount * colliderCount;

    const posOff = payloadBase + input.positionsOffset;
    const idxOff = payloadBase + input.quatIndicesOffset;
    const qcOff = payloadBase + input.quatComponentsOffset;
    const aabbOff = payloadBase + input.aabbsOffset;

    const posQ = new Uint16Array(arrayBuffer, posOff, nBodies * 3);
    const quatIdx = new Uint8Array(arrayBuffer, idxOff, nBodies);
    const quatComp = new Int16Array(arrayBuffer, qcOff, nBodies * 3);
    const aabbQ = new Uint16Array(arrayBuffer, aabbOff, nCols * 6);

    const poses = new Float32Array(nBodies * 10);
    const posSpanX = input.posMax[0] - input.posMin[0];
    const posSpanY = input.posMax[1] - input.posMin[1];
    const posSpanZ = input.posMax[2] - input.posMin[2];
    const posMinX = input.posMin[0], posMinY = input.posMin[1], posMinZ = input.posMin[2];

    for (let i = 0; i < nBodies; i++) {
      const p3 = i * 3;
      const o = i * 10;
      poses[o] = posMinX + (posQ[p3] / 65535) * posSpanX;
      poses[o + 1] = posMinY + (posQ[p3 + 1] / 65535) * posSpanY;
      poses[o + 2] = posMinZ + (posQ[p3 + 2] / 65535) * posSpanZ;

      const li = quatIdx[i];
      const c0 = (quatComp[p3] / 32767) * QUAT_MAX_COMP;
      const c1 = (quatComp[p3 + 1] / 32767) * QUAT_MAX_COMP;
      const c2 = (quatComp[p3 + 2] / 32767) * QUAT_MAX_COMP;
      const largest = Math.sqrt(Math.max(0, 1 - (c0 * c0 + c1 * c1 + c2 * c2)));
      let qx, qy, qz, qw;
      if (li === 0) { qx = largest; qy = c0; qz = c1; qw = c2; }
      else if (li === 1) { qx = c0; qy = largest; qz = c1; qw = c2; }
      else if (li === 2) { qx = c0; qy = c1; qz = largest; qw = c2; }
      else { qx = c0; qy = c1; qz = c2; qw = largest; }

      const invLen = 1 / (Math.hypot(qx, qy, qz, qw) || 1);
      poses[o + 3] = qx * invLen;
      poses[o + 4] = qy * invLen;
      poses[o + 5] = qz * invLen;
      poses[o + 6] = qw * invLen;
      poses[o + 7] = 1;
      poses[o + 8] = 1;
      poses[o + 9] = 1;
    }

    const aabbs = new Float32Array(nCols * 6);
    const aSpanX = input.aabbMax[0] - input.aabbMin[0];
    const aSpanY = input.aabbMax[1] - input.aabbMin[1];
    const aSpanZ = input.aabbMax[2] - input.aabbMin[2];
    const aMinX = input.aabbMin[0], aMinY = input.aabbMin[1], aMinZ = input.aabbMin[2];
    for (let i = 0; i < nCols; i++) {
      const o = i * 6;
      aabbs[o] = aMinX + (aabbQ[o] / 65535) * aSpanX;
      aabbs[o + 1] = aMinY + (aabbQ[o + 1] / 65535) * aSpanY;
      aabbs[o + 2] = aMinZ + (aabbQ[o + 2] / 65535) * aSpanZ;
      aabbs[o + 3] = aMinX + (aabbQ[o + 3] / 65535) * aSpanX;
      aabbs[o + 4] = aMinY + (aabbQ[o + 4] / 65535) * aSpanY;
      aabbs[o + 5] = aMinZ + (aabbQ[o + 5] / 65535) * aSpanZ;
    }

    const jumpableFrames = new Array(input.frameCount);
    for (let f = 0; f < input.frameCount; f++) {
      jumpableFrames[f] = f >= input.jumpableFrameIndex ? 1 : 0;
    }

    clips.set(`${input.sourceLane}:${input.targetLane}:${input.style}`, {
      ...input,
      poses,
      aabbs,
      jumpableFrames,
    });
  }

  return { payload, clips };
}

function quatAngleDeg(ax, ay, az, aw, bx, by, bz, bw) {
  // Stable relative rotation angle: 2 * atan2(|q_rel.xyz|, |q_rel.w|), avoiding acos(1 - eps) cancellation.
  const rw = aw * bw + ax * bx + ay * by + az * bz;
  const rx = aw * bx - ax * bw - ay * bz + az * by;
  const ry = aw * by + ax * bz - ay * bw - az * bx;
  const rz = aw * bz - ax * by + ay * bx - az * bw;
  return (2 * Math.atan2(Math.hypot(rx, ry, rz), Math.abs(rw)) * 180) / Math.PI;
}

function main() {
  assert.ok(fs.existsSync(SRC_PATH), `Missing source JSON: ${SRC_PATH}`);
  assert.ok(fs.existsSync(BIN_PATH), `Missing packed BIN: ${BIN_PATH}`);

  const jsonBuf = fs.readFileSync(SRC_PATH);
  const jsonText = jsonBuf.toString('utf8');
  const binBuf = fs.readFileSync(BIN_PATH);
  const binArrayBuffer = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength);

  const jsonGz = zlib.gzipSync(jsonBuf, { level: 9 });
  const binGz = zlib.gzipSync(binBuf, { level: 9 });

  const orig = decodeJsonPayload(jsonText);
  const dec = decodeBinaryPayload(binArrayBuffer);

  assert.equal(dec.payload.schemaVersion, 1);
  assert.equal(dec.payload.defaultPhysicsSimulated, false);
  assert.equal(dec.payload.fixedStepRestored, true);
  assert.equal(dec.payload.sourcePrefab, EXPECTED_PREFAB);
  assert.equal(dec.clips.size, 12, 'Expected 12 clips in binary payload');

  for (const [source, target] of EXPECTED_LANE_PAIRS) {
    for (let style = 0; style < 3; style++) {
      assert.ok(dec.clips.has(`${source}:${target}:${style}`), `Missing clip ${source}->${target} style ${style}`);
    }
  }

  let totalFrames = 0;
  let totalBodies = 0;
  let totalColliders = 0;
  let maxPosErr = 0;
  let maxQuatDegErr = 0;
  let maxQuatNormErr = 0;
  let maxAabbOutwardExpand = 0;
  let maxAabbShrinkViolation = 0;

  for (const [key, origClip] of orig.clips) {
    const decClip = dec.clips.get(key);
    assert.ok(decClip, `Missing clip ${key}`);
    assert.equal(decClip.id, origClip.id);
    assert.equal(decClip.frameCount, origClip.frameCount);
    assert.equal(decClip.sampleRate, origClip.sampleRate);
    assert.equal(decClip.duration, origClip.duration);
    assert.equal(decClip.isJumpable, origClip.isJumpable);
    assert.equal(decClip.jumpableAt, origClip.jumpableAt);
    assert.equal(decClip.bodies.length, 3);
    assert.equal(decClip.colliders.length, 3);
    assert.deepEqual(decClip.jumpableFrames, origClip.jumpableFrames, `jumpableFrames mismatch for ${key}`);

    totalFrames += origClip.frameCount;
    const nBodies = origClip.frameCount * origClip.bodies.length;
    const nCols = origClip.frameCount * origClip.colliders.length;
    totalBodies += nBodies;
    totalColliders += nCols;

    for (let i = 0; i < nBodies; i++) {
      const o = i * 10;
      for (let k = 0; k < 3; k++) {
        maxPosErr = Math.max(maxPosErr, Math.abs(decClip.poses[o + k] - origClip.poses[o + k]));
      }
      assert.equal(decClip.poses[o + 7], 1);
      assert.equal(decClip.poses[o + 8], 1);
      assert.equal(decClip.poses[o + 9], 1);

      const qLen = Math.hypot(
        decClip.poses[o + 3], decClip.poses[o + 4], decClip.poses[o + 5], decClip.poses[o + 6],
      );
      maxQuatNormErr = Math.max(maxQuatNormErr, Math.abs(qLen - 1));

      const ang = quatAngleDeg(
        origClip.poses[o + 3], origClip.poses[o + 4], origClip.poses[o + 5], origClip.poses[o + 6],
        decClip.poses[o + 3], decClip.poses[o + 4], decClip.poses[o + 5], decClip.poses[o + 6],
      );
      maxQuatDegErr = Math.max(maxQuatDegErr, ang);
    }

    for (let i = 0; i < nCols; i++) {
      const o = i * 6;
      for (let k = 0; k < 3; k++) {
        const origMin = origClip.aabbs[o + k];
        const origMax = origClip.aabbs[o + k + 3];
        const decMin = decClip.aabbs[o + k];
        const decMax = decClip.aabbs[o + k + 3];

        assert.ok(decMin <= origMin + 1e-6, `${key} col ${i} axis ${k}: decMin ${decMin} > origMin ${origMin}`);
        assert.ok(decMax >= origMax - 1e-6, `${key} col ${i} axis ${k}: decMax ${decMax} < origMax ${origMax}`);

        maxAabbShrinkViolation = Math.max(maxAabbShrinkViolation, decMin - origMin, origMax - decMax);
        maxAabbOutwardExpand = Math.max(maxAabbOutwardExpand, origMin - decMin, decMax - origMax);
      }
    }
  }

  assert.ok(maxPosErr <= 0.001, `Position error ${maxPosErr} m > 0.001 m`);
  assert.ok(maxQuatDegErr <= 0.1, `Quaternion error ${maxQuatDegErr} deg > 0.1 deg`);
  assert.ok(maxAabbOutwardExpand <= 0.002, `AABB outward expansion ${maxAabbOutwardExpand} m > 0.002 m`);
  assert.ok(maxQuatNormErr <= 1e-6, `Quaternion unit length error ${maxQuatNormErr} > 1e-6`);

  // Decode time benchmark (5 warmup + 25 timed runs)
  for (let i = 0; i < 5; i++) {
    decodeJsonPayload(jsonText);
    decodeBinaryPayload(binArrayBuffer);
  }
  const ITERS = 25;
  const jsonStart = performance.now();
  for (let i = 0; i < ITERS; i++) decodeJsonPayload(jsonText);
  const jsonDecodeMs = (performance.now() - jsonStart) / ITERS;

  const binStart = performance.now();
  for (let i = 0; i < ITERS; i++) decodeBinaryPayload(binArrayBuffer);
  const binDecodeMs = (performance.now() - binStart) / ITERS;

  console.log('[verify-collapse-bake] ALL ASSERTIONS PASSED');
  console.log(`  Clips: ${dec.clips.size}, Frames: ${totalFrames}, Body samples: ${totalBodies}, Collider AABBs: ${totalColliders}`);
  console.log(`  Max position error:        ${(maxPosErr * 1000).toFixed(4)} mm (limit <= 1.0000 mm)`);
  console.log(`  Max quaternion angle err:  ${maxQuatDegErr.toFixed(6)} deg (limit <= 0.100000 deg)`);
  console.log(`  Max quaternion norm err:   ${maxQuatNormErr.toExponential(3)}`);
  console.log(`  Max AABB outward expand:   ${(maxAabbOutwardExpand * 1000).toFixed(4)} mm (limit <= 2.0000 mm)`);
  console.log(`  Max AABB shrink violation: ${maxAabbShrinkViolation <= 0 ? '0 (strict enclosure)' : maxAabbShrinkViolation}`);
  console.log(`  Raw size:    ${jsonBuf.length} B -> ${binBuf.length} B (-${((1 - binBuf.length / jsonBuf.length) * 100).toFixed(2)}%)`);
  console.log(`  Gzip size:   ${jsonGz.length} B -> ${binGz.length} B (-${((1 - binGz.length / jsonGz.length) * 100).toFixed(2)}%)`);
  console.log(`  Decode time: JSON ${jsonDecodeMs.toFixed(2)} ms -> BIN ${binDecodeMs.toFixed(2)} ms (${(jsonDecodeMs / binDecodeMs).toFixed(2)}x faster)`);
}

main();
