/** Web Audio's shape for unit tests, which have none: it plays nothing, and says what was asked of it. */

/** As a browser does: no value that's not a number, and no time before the start. */
function real(...values: number[]) {
  for (const value of values) if (!Number.isFinite(value)) throw new TypeError('not a finite number');
}
function time(...times: number[]) {
  real(...times);
  if (times.some((at) => at < 0)) throw new RangeError('a time before 0');
}

class FakeParam {
  value = 0;
  /** When its last ramp ends, and whether it was cancelled before that: then a browser jumps back to where it began. */
  ramped = 0;
  jumped = false;
  setValueAtTime(value: number, at: number) {
    real(value);
    time(at);
    this.value = value;
  }
  linearRampToValueAtTime(value: number, at: number) {
    this.ramped = at;
    this.setValueAtTime(value, at);
  }
  exponentialRampToValueAtTime(value: number, at: number) {
    if (value === 0) throw new RangeError('an exponential ramp to 0');
    this.setValueAtTime(value, at);
  }
  setTargetAtTime(value: number, at: number, constant: number) {
    time(constant);
    this.setValueAtTime(value, at);
  }
  setValueCurveAtTime(values: Float32Array | number[], at: number, duration: number) {
    if (values.length < 2 || duration <= 0) throw new RangeError('no curve');
    real(...values);
    time(at);
  }
  cancelScheduledValues(at: number) {
    time(at);
    this.jumped ||= at < this.ramped;
  }
}

const node = () => ({
  gain: new FakeParam(),
  frequency: new FakeParam(),
  detune: new FakeParam(),
  pan: new FakeParam(),
  Q: new FakeParam(),
  playbackRate: new FakeParam(),
  threshold: new FakeParam(),
  ratio: new FakeParam(),
  attack: new FakeParam(),
  release: new FakeParam(),
  connect: () => undefined,
  disconnect: () => undefined,
  start: (at = 0) => {
    time(at);
  },
  stop: (at = 0) => {
    time(at);
  },
});

export class FakeAudioContext {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  sampleRate = 100;
  destination = node();
  /** Every gain and filter made, the first one first. */
  gains: ReturnType<typeof node>[] = [];
  filters: ReturnType<typeof node>[] = [];
  createGain() {
    const made = node();
    this.gains.push(made);
    return made;
  }
  createBiquadFilter() {
    const made = node();
    this.filters.push(made);
    return made;
  }
  createStereoPanner = node;
  createOscillator = node;
  createBufferSource = node;
  createConvolver = node;
  createDynamicsCompressor = node;
  createBuffer(_channels: number, length: number) {
    if (length < 1) throw new RangeError('an empty buffer');
    return { getChannelData: () => new Float32Array(length) };
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
}
/** `connect` tells a param from a node by this. */
export { FakeParam as FakeAudioParam };
