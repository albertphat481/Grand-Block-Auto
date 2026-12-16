/**
 * Tiny opt-in section timer for the frame loop. Enable with ?prof in the
 * URL; marks are free when disabled so it can stay wired in animate().
 */
export class FrameProfiler {
  constructor(enabled = false) {
    this.enabled = enabled;
    this._sums = {};
    this._counts = {};
  }

  mark(name, ms) {
    if (!this.enabled) return;
    this._sums[name] = (this._sums[name] || 0) + ms;
    this._counts[name] = (this._counts[name] || 0) + 1;
  }

  snapshot() {
    const averages = {};
    for (const name of Object.keys(this._sums)) {
      averages[name] = this._sums[name] / this._counts[name];
    }
    return averages;
  }

  reset() {
    this._sums = {};
    this._counts = {};
  }
}
