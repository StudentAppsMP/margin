// Words arrive in small groups. This decides how fast to write their letters, so that they appear one at a time,
// at an even pace, but never more than about a third of a second behind the speaker.
export class Typer {
  constructor() { this.reset(); }
  reset() { this.gap = 0.6; this.at = 0; this.rate = 0; this.owed = 0; }
  /** New words are here: `left` letters are waiting to be written. `now` is in seconds. */
  push(left, now) {
    const gap = now - this.at;
    // Words that come in together count once, and a pause in the talk says nothing about the pace.
    if (gap > 0.08) { if (this.at && gap < 3) this.gap += (gap - this.gap) * 0.3; this.at = now; }
    this.rate = Math.max(12, left / Math.max(0.12, Math.min(0.35, this.gap * 0.95)));
  }
  /** How many letters to write now, `seconds` after the last time. */
  take(seconds) { this.owed += this.rate * Math.min(seconds, 0.25); const n = Math.floor(this.owed); this.owed -= n; return n; }
}
