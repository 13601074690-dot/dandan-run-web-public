type Cue = 'warning' | 'launch' | 'pickup' | 'use' | 'ice' | 'fire' | 'goo' | 'hit' | 'rage-tick' | 'rage-trigger' | 'near-miss';
type Tone = [number, number, number, number, OscillatorType];

const NOTES: Record<Cue, readonly Tone[]> = {
  warning: [[650, 650, .13, 0, 'triangle'], [900, 900, .18, .17, 'triangle']],
  launch: [[240, 820, .21, 0, 'sawtooth']],
  pickup: [[590, 690, .13, 0, 'sine'], [870, 1120, .22, .075, 'triangle']],
  use: [[545, 310, .18, 0, 'triangle']],
  ice: [[900, 390, .22, 0, 'sine'], [1700, 950, .19, .045, 'triangle']],
  fire: [[144, 44, .35, 0, 'triangle'], [230, 85, .19, .025, 'sawtooth']],
  goo: [[180, 76, .29, 0, 'sine'], [96, 66, .29, .07, 'triangle']],
  hit: [[190, 52, .24, 0, 'triangle'], [930, 240, .12, .018, 'triangle']],
  'rage-tick': [[405, 312, .085, 0, 'triangle'], [790, 560, .055, .018, 'sine']],
  'rage-trigger': [[142, 35, .43, 0, 'sine'], [285, 62, .28, .02, 'triangle'],
    [138, 740, .16, .41, 'sawtooth'], [980, 170, .15, .56, 'triangle']],
  'near-miss': [[360, 980, .105, 0, 'triangle'], [760, 1340, .13, .035, 'sine']],
};

export class RunGadgetAudio {
  private context: AudioContext | null = null;
  private readonly rageNotes = new Set<OscillatorNode>();

  unlock(): void {
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {});
    } catch {
      // Visual cues remain available without an audio context.
    }
  }

  play(cue: Cue, hitCount = 1): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const pitch = cue === 'rage-tick'
      ? 2 ** (Math.min(3, Math.max(0, hitCount - 1)) / 5)
      : cue === 'near-miss'
        ? 2 ** (Math.min(4, Math.max(0, hitCount - 1)) / 12)
        : 1;
    for (const [from, to, duration, delay, wave] of NOTES[cue]) {
      const at = context.currentTime + delay;
      const source = context.createOscillator();
      const volume = context.createGain();
      source.type = wave;
      source.frequency.setValueAtTime(from * pitch, at);
      source.frequency.exponentialRampToValueAtTime(to * pitch, at + duration);
      volume.gain.setValueAtTime(.001, at);
      volume.gain.exponentialRampToValueAtTime(wave === 'sawtooth' ? .033 : .075, at + .026);
      volume.gain.exponentialRampToValueAtTime(.001, at + duration);
      source.connect(volume).connect(context.destination);
      if (cue === 'rage-tick' || cue === 'rage-trigger') this.rageNotes.add(source);
      source.onended = () => {
        this.rageNotes.delete(source);
        source.disconnect();
        volume.disconnect();
      };
      source.start(at); source.stop(at + duration);
    }
  }

  stopRage(): void {
    for (const source of this.rageNotes) source.stop();
    this.rageNotes.clear();
  }

  dispose(): void {
    this.stopRage();
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
  }
}

