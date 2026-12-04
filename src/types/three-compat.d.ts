import 'three';
import type { Interpolant, TypedArray } from 'three';

// r186 assigns this factory in KeyframeTrack.setInterpolation().
// @types/three 0.186 omits the dynamically assigned member.
// Declaration only: no runtime or animation data is changed.
declare module 'three' {
  interface KeyframeTrack {
    createInterpolant(result?: TypedArray): Interpolant;
  }
}
