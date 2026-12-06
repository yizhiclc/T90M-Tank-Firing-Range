'use strict';
/* ============================================================================
   80_ui.js : HUD, hover armour analysis, firing, replay controls, sound
   ============================================================================ */
const HOVER = { e: null, mouse: { x: -1, y: -1, inside: false }, ray: new Raycaster(), group: null, key: '', o: null, d: null, lastShot: null, nShots: 0, frozen: false };
const UI = { toastT: 0, logCount: 0, modsBuilt: false };

/* ------------------------------- shell icons -------------------------------- */
function shellIcon(sh) {
  const c = sh.color;
  const g = (inner) => `<svg viewBox="0 0 80 26" width="76" height="26"><g fill="none" stroke="${c}" stroke-width="1.4" stroke-linejoin="round">${inner}</g></svg>`;
  switch (sh.model) {
    case 'kornet': return g(`<path d="M8 10h50l8 3-8 3H8z" fill="${c}22"/><path d="M66 13h9"/><path d="M8 10l-5-4M8 16l-5 4M14 10l-4-4M14 16l-4 4"/><path d="M30 10l-4-3M30 16l-4 3" stroke-width="1"/><path d="M2 13h-0" />`);
    case 'javelin': return g(`<path d="M8 10h52a3 3 0 0 1 0 6H8z" fill="${c}22"/><path d="M30 10l-6-5M30 16l-6 5M10 10l-5-4M10 16l-5 4"/><circle cx="62" cy="13" r="2.4" fill="${c}55"/>`);
    case 'rpg': return g(`<path d="M30 9l14-1 10 5-10 5-14-1z" fill="${c}30"/><path d="M54 13h8l6 0"/><path d="M8 12h22v2H8z"/><path d="M8 12l-4-4M8 14l-4 4"/>`);
    case 'grad': return g(`<path d="M4 11h62l8 2-8 2H4z" fill="${c}22"/><path d="M6 11l-3-4M6 15l-3 4M10 11l-2-4M10 15l-2 4"/><path d="M58 11v4" stroke-width="2"/>`);
    case 'bomb': return g(`<path d="M14 7h34c10 0 18 3 22 6-4 3-12 6-22 6H14l-4-3v-6z" fill="${c}26"/><path d="M14 7l-8-4v20l8-4M10 4v18"/><path d="M50 7v12" stroke-width="2.2"/>`);
    case 'iron': return g(`<path d="M24 5l26-1 8 6-1 10-9 5-24-1-6-7 1-8z" fill="${c}40"/><path d="M30 9l8 3M44 15l6-2M34 19l4-3" stroke-width="1"/>`);
    case 'fpv': return g(`<circle cx="20" cy="7" r="5"/><circle cx="20" cy="19" r="5"/><circle cx="40" cy="7" r="5"/><circle cx="40" cy="19" r="5"/><path d="M20 7l20 12M20 19l20-12" stroke-width="2"/><path d="M44 10h18l10 3-10 3H44z" fill="${c}40"/>`);
    case 'rkg3': return g(`<path d="M42 8h18a5 5 0 0 1 0 10H42z" fill="${c}40"/><path d="M28 12h14v2H28z"/><path d="M28 13L14 6v14z" fill="${c}22"/>`);
    case 'lancet': return g(`<path d="M8 12h56l8 1-8 1H8z" fill="${c}33"/><path d="M50 13l-6-9M50 13l-6 9M22 13l-6-10M22 13l-6 10"/><path d="M5 7v12" stroke-width="2"/>`);
    case 'efp': return g(`<path d="M32 8c6-1 14 0 22 5-8 5-16 6-22 5l-5 3V5z" fill="${c}55"/><path d="M8 10h14M4 13h18M8 16h14" stroke-width="1"/>`);
    case 'krasnopol': return g(`<path d="M6 10h52l12 3-12 3H6z" fill="${c}26"/><path d="M50 10l-3-5M50 16l-3 5M12 10l-4-6M12 16l-4 6"/><circle cx="68" cy="13" r="1.5" fill="${c}"/>`);
    case 'mine': return g(`<path d="M14 15c0-3 12-5 26-5s26 2 26 5v3c0 3-12 5-26 5s-26-2-26-5z" fill="${c}40"/><path d="M33 10V6h14v4" fill="${c}33"/>`);
    case 'molotov': return g(`<path d="M22 9h22c4 0 6 2 6 4s-2 4-6 4H22l-4-2v-4z" fill="${c}30"/><path d="M50 12h8v2h-8z"/><path d="M58 13c4-6 8-4 12-8-1 5 2 7-1 11-3 3-8 2-11-3z" fill="${c}55"/>`);
    case 'ball': return g(`<circle cx="44" cy="13" r="9" fill="${c}40"/><path d="M14 10h16M10 13h20M14 16h16" stroke-width="1"/>`);
    case 'stone': return g(`<path d="M30 6l14-2 10 6 2 9-8 6-16-1-6-8z" fill="${c}40"/><path d="M36 10l6 3M44 16l5 1" stroke-width="1"/>`);
    case 'pig': return g(`<path d="M14 13c0-5 8-8 20-8h14c6 0 10 2 13 4l7 1.5c1.5 .4 2 1.6 2 2.5s-.5 2.1-2 2.5l-7 1.5c-3 2-7 4-13 4H34c-12 0-20-3-20-8z" fill="${c}38"/><path d="M68 10.5v5" stroke-width="2"/><path d="M50 6l-4-4-2 5M24 19l-6 4M40 20l-6 4M20 8l-6-3" stroke-width="1.2"/><path d="M14 13c-3 0-5-2-4-4 1-1.6 3-.6 2 1" stroke-width="1"/><circle cx="58" cy="10" r=".9" fill="${c}"/><path d="M76 13h3M76 9l2-1M76 17l2 1" stroke-width="1"/>`);
  }
  switch (sh.type) {
    case 'ap': return g(`<path d="M6 8h34l14 5-14 5H6z" fill="${c}22"/><path d="M40 8c8 0 16 3 22 5-6 2-14 5-22 5" fill="${c}33"/><path d="M62 13h8" /><path d="M10 6v14M16 7v12" stroke-width="2"/>`);
    case 'apds': return g(`<path d="M4 9l10-1v10l-10-1z" fill="${c}22"/><path d="M14 11h40l12 2-12 2H14z" fill="${c}44"/><path d="M4 6l8 3M4 20l8-3"/>`);
    case 'apfsds': return g(`<path d="M4 8l6 5-6 5z" fill="${c}33"/><path d="M10 12h56l8 1-8 1H10z" fill="${c}55"/><path d="M12 9l6 4-6 4M20 9l6 4-6 4" />`);
    case 'hesh': return g(`<path d="M6 8h36c8 0 14 2 16 5-2 3-8 5-16 5H6z" fill="${c}26"/><path d="M34 8v10" stroke-width="2.2"/><path d="M12 8v10M16 8v10" stroke-width="1.2"/>`);
    case 'heat': return g(`<path d="M6 8h28l14 5-14 5H6z" fill="${c}22"/><path d="M48 13h24"/><path d="M6 6l6 2M6 20l6-2"/><path d="M14 8v10" stroke-width="2"/>`);
    default: return g(`<path d="M6 7h38l14 6-14 6H6z" fill="${c}30"/><path d="M12 7v12M18 7v12" stroke-width="2"/><path d="M58 13h8"/>`);
  }
}

/* --------------------------------- sound ------------------------------------
   Realistic heavy-metal sound design, synthesised with Web Audio:
   filtered noise + modal resonator banks (steel plate rings), sub-bass thumps (pitch-dropping sine),
   convolution reverb (generated hangar impulse response), bus compressor and a slow-motion low-pass.
   No pure melodic tones anywhere.                                                              */
const SFX = {
  ctx: null, on: true, vol: 1, slow: 1, bus: null, master: null, lp: null, wet: null, white: null, brown: null, impulse: null, fireNode: null, fireGain: null, popT: 0,
  init() {
    if (this.ctx || !this.on) return;
    try {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 7; comp.attack.value = 0.002; comp.release.value = 0.28;
      this.master = c.createGain(); this.master.gain.value = this.level();
      this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 19000; this.lp.Q.value = 0.5;
      this.bus = c.createGain();
      const dry = c.createGain(), verb = c.createConvolver(); this.wet = c.createGain(); this.wet.gain.value = 0.24;
      verb.buffer = this.makeIR(c, 2.6);
      this.bus.connect(dry); this.bus.connect(verb); verb.connect(this.wet); dry.connect(this.lp); this.wet.connect(this.lp);
      this.lp.connect(comp); comp.connect(this.master); this.master.connect(c.destination);
      // noise sources
      const n = c.sampleRate * 3;
      this.white = c.createBuffer(1, n, c.sampleRate); this.brown = c.createBuffer(1, n, c.sampleRate);
      const w = this.white.getChannelData(0), b = this.brown.getChannelData(0); let last = 0;
      for (let i = 0; i < n; i++) { const r = Math.random() * 2 - 1; w[i] = r; last = (last + 0.02 * r) / 1.02; b[i] = last * 3.4; }
      const ni = Math.floor(c.sampleRate * 0.02); this.impulse = c.createBuffer(1, ni, c.sampleRate); const im = this.impulse.getChannelData(0);
      for (let i = 0; i < ni; i++) im[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ni, 3);
    } catch (e) { this.ctx = null; }
  },
  makeIR(c, sec) {
    const n = Math.floor(c.sampleRate * sec), ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const x = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.8); y += (x - y) * (0.55 - 0.45 * i / n); d[i] = y * 1.6; } }
    return ir;
  },
  ok() { return this.ctx && this.on && this.vol > 0; },
  /** the master gain after the compressor: 1.25 at full volume (the level everything was mixed at), the slider's square below that (closer to how loud it
      sounds than a straight line), 0 when muted - so muting also silences what is already ringing (the fire crackle, reverb tails) */
  level() { return this.on ? 1.25 * this.vol * this.vol : 0; },
  setVol(v) { this.vol = clamp(v, 0, 1); this.apply(); },
  apply() { if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.03); },      // a 30 ms glide: no click
  src(buf, t, dur) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.start(t, Math.random() * Math.max(0.01, buf.duration - dur - 0.05)); s.stop(t + dur + 0.05); return s; },
  env(g, t, a, hold, r, peak) { const p = g.gain; p.cancelScheduledValues(t); p.setValueAtTime(0.0001, t); p.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); p.setValueAtTime(Math.max(0.0002, peak), t + a + hold); p.exponentialRampToValueAtTime(0.0001, t + a + hold + r); },
  /** filtered noise burst: type lowpass/highpass/bandpass, cutoff sweeping f0->f1 */
  noise(buf, when, a, hold, r, peak, type, f0, f1, q = 0.7) {
    if (!this.ok()) return; const c = this.ctx, t = c.currentTime + when, k = this.slow, dur = (a + hold + r) * k;
    const s = this.src(buf === 'brown' ? this.brown : this.white, t, dur), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1 / Math.pow(k, 0.5)), t + dur);
    this.env(g, t, a, hold * k, r * k, peak); s.connect(f); f.connect(g); g.connect(this.bus);
  },
  /** sub-bass thump: short pitch-dropping sine (kick-like), never a melodic beep */
  thump(when, f0, f1, dur, peak) {
    if (!this.ok()) return; const c = this.ctx, t = c.currentTime + when, k = this.slow, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur * k);
    this.env(g, t, 0.004, 0.01, dur * k, peak); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur * k + 0.1);
  },
  /** metal ringing: a bank of inharmonic, randomised, low-Q resonators excited by a noise impulse */
  modal(when, base, count, gain, decay, q = 14) {
    if (!this.ok()) return; const c = this.ctx, t = c.currentTime + when, k = this.slow;
    const s = c.createBufferSource(); s.buffer = this.impulse;
    let f = base * (0.9 + 0.2 * Math.random());
    for (let i = 0; i < count; i++) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q * (0.7 + 0.6 * Math.random());
      const g = c.createGain(), d = decay * (1 - 0.55 * i / count) * k * (0.8 + 0.4 * Math.random());
      g.gain.setValueAtTime(gain * 6 / (1 + i * 0.9), t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(bp); bp.connect(g); g.connect(this.bus); f *= 1.35 + 0.55 * Math.random();
    }
    s.start(t);
  },
  ticks(when, n, span, peak, f0 = 2500, f1 = 7000) { for (let i = 0; i < n; i++) this.noise('white', when + Math.random() * span, 0.001, 0.002, 0.015 + Math.random() * 0.03, peak * (0.3 + 0.7 * Math.random()), 'bandpass', f0 + Math.random() * (f1 - f0), f0 * 0.6, 4); },
  setSlow(on) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime; this.slow = on ? 1.6 : 1;
    this.lp.frequency.cancelScheduledValues(t); this.lp.frequency.setTargetAtTime(on ? 2400 : 19000, t, 0.12);
    this.wet.gain.setTargetAtTime(on ? 0.42 : 0.24, t, 0.2);
  },

  /* ---------------------------------- events ---------------------------------- */
  fire() {                       // main gun report: crack + body + sub thump
    this.noise('white', 0, 0.002, 0.012, 0.10, 0.85, 'highpass', 1400, 600, 0.5);
    this.noise('brown', 0, 0.004, 0.05, 0.85, 1.0, 'lowpass', 1100, 90, 0.7);
    this.noise('white', 0, 0.004, 0.03, 0.35, 0.55, 'bandpass', 420, 140, 0.9);
    this.thump(0, 92, 30, 0.42, 0.95);
  },
  whoosh() {                     // supersonic shell passing
    this.noise('white', 0, 0.55, 0.12, 0.5, 0.42, 'bandpass', 500, 2600, 1.1);
    this.noise('brown', 0, 0.7, 0.05, 0.35, 0.3, 'lowpass', 260, 520, 0.6);
  },
  rocket() {                     // launch: pop of the booster, then the roaring hiss of the motor flying in
    this.noise('white', 0, 0.002, 0.02, 0.18, 0.6, 'highpass', 900, 500, 0.6); this.thump(0, 120, 40, 0.18, 0.5);
    this.noise('white', 0.05, 0.35, 0.6, 0.5, 0.5, 'bandpass', 1400, 700, 0.9);
    this.noise('brown', 0.05, 0.4, 0.7, 0.4, 0.55, 'lowpass', 700, 260, 0.7);
  },
  whistle() {                    // falling bomb / iron lump: a descending airy whistle (band-passed noise, no tone) and the rush of air
    this.noise('white', 0, 0.3, 0.55, 0.25, 0.42, 'bandpass', 2600, 700, 14);
    this.noise('white', 0.1, 0.4, 0.5, 0.3, 0.3, 'bandpass', 900, 300, 2);
  },
  drone() {                      // an FPV quad / a loitering munition coming in: the buzzing whine of the motors, rising as it closes in
    if (!this.ok()) return; const c = this.ctx, t = c.currentTime, k = this.slow, o = c.createOscillator(), f = c.createBiquadFilter(), gN = c.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(330, t + 1.4 * k);
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2; this.env(gN, t, 0.25 * k, 0.9 * k, 0.4 * k, 0.16);
    o.connect(f); f.connect(gN); gN.connect(this.bus); o.start(t); o.stop(t + 1.8 * k);
    this.noise('white', 0, 0.3, 0.9, 0.4, 0.12, 'bandpass', 2400, 3200, 2);
  },
  glass() {                      // a bottle smashing
    this.noise('white', 0, 0.001, 0.01, 0.12, 0.6, 'highpass', 3500, 2500, 0.8); this.ticks(0.01, 24, 0.35, 0.3, 3000, 9000);
  },
  toss() { this.noise('white', 0, 0.05, 0.12, 0.3, 0.22, 'bandpass', 700, 1500, 1.2); },      // something thrown through the air
  splat() {                      // the pig at 2 km/s: the sonic crack it drags along, a colossal wet slap, ringing steel, the hiss of steam
    this.noise('white', 0, 0.001, 0.004, 0.05, 0.9, 'highpass', 2500, 900, 0.6);
    this.noise('brown', 0.004, 0.002, 0.05, 0.9, 1.0, 'lowpass', 900, 70, 0.8); this.thump(0.004, 64, 20, 0.9, 1.0);
    this.noise('pink', 0.01, 0.003, 0.08, 0.5, 0.75, 'bandpass', 520, 140, 1.2); this.modal(0.02, 190, 8, 0.35, 0.9, 10);
    this.noise('white', 0.08, 0.3, 0.9, 1.4, 0.22, 'highpass', 3200, 2200, 0.5);
  },
  crash() {                      // the iron lump: a huge dull blow and grinding, ringing steel
    this.noise('brown', 0, 0.002, 0.06, 1.0, 1.0, 'lowpass', 600, 60, 0.8); this.thump(0, 70, 22, 0.8, 1.0);
    this.modal(0, 160, 10, 0.5, 1.2, 9); this.modal(0.03, 420, 8, 0.3, 0.7, 14); this.ticks(0.04, 30, 0.9, 0.35, 900, 5000);
  },
  impact() {                     // steel plate hit
    this.noise('white', 0, 0.001, 0.008, 0.07, 1.0, 'highpass', 900, 500, 0.6);
    this.noise('brown', 0, 0.002, 0.03, 0.30, 0.9, 'lowpass', 420, 110, 0.8);
    this.modal(0, 310, 8, 0.35, 0.55, 16); this.thump(0, 120, 42, 0.26, 0.7);
    this.ticks(0.02, 6, 0.18, 0.18);
  },
  era() {                        // reactive armour brick: sharp bang + flying plate
    this.noise('white', 0, 0.001, 0.02, 0.16, 1.0, 'highpass', 500, 300, 0.5);
    this.noise('brown', 0, 0.002, 0.04, 0.45, 0.9, 'lowpass', 900, 100, 0.7);
    this.thump(0, 150, 48, 0.2, 0.8); this.modal(0.01, 520, 7, 0.28, 0.35, 12); this.ticks(0.05, 10, 0.4, 0.2);
  },
  pen() {                        // perforation: tearing steel + crunch
    this.noise('white', 0, 0.002, 0.03, 0.36, 0.95, 'bandpass', 1900, 260, 0.9);
    this.noise('brown', 0, 0.004, 0.05, 0.5, 1.0, 'lowpass', 600, 80, 0.8);
    this.modal(0, 240, 9, 0.4, 0.75, 14); this.thump(0, 100, 34, 0.38, 0.9); this.ticks(0.05, 14, 0.5, 0.3, 1500, 6000);
  },
  rico() {                       // scrape + whining ricochet (noisy, not tonal)
    this.noise('white', 0, 0.001, 0.02, 0.14, 0.8, 'highpass', 2600, 1800, 0.6);
    this.noise('white', 0.02, 0.02, 0.05, 0.85, 0.5, 'bandpass', 5200, 1500, 9);
    this.noise('brown', 0, 0.002, 0.02, 0.18, 0.7, 'lowpass', 500, 160, 0.7); this.modal(0, 900, 6, 0.2, 0.4, 20);
  },
  boom() {                       // internal explosion of a shell
    this.noise('white', 0, 0.001, 0.015, 0.14, 1.0, 'highpass', 1000, 500, 0.5);
    this.noise('brown', 0, 0.003, 0.08, 1.4, 1.0, 'lowpass', 1500, 70, 0.7);
    this.thump(0, 80, 24, 0.7, 1.0); this.modal(0.01, 150, 8, 0.35, 0.9, 10); this.ticks(0.06, 26, 0.7, 0.4, 1200, 5500);
  },
  megaBoom(s = 1) {              // a heavy bomb (s = 1: 476 kg, a FAB-250 ~0.6): the crack, a chest-deep blast that rolls on for seconds, the ground heaving, then the earth raining down
    const d = 0.55 + 0.45 * s;
    this.noise('white', 0, 0.001, 0.03, 0.3, 1.0, 'highpass', 800, 300, 0.5);
    this.noise('brown', 0, 0.004, 0.25 * d, 3.2 * d, 1.0, 'lowpass', 900, 38 / Math.sqrt(s), 0.7);
    this.thump(0, 52 / Math.sqrt(s), 16 / Math.sqrt(s), 1.6 * d, 1.0); if (s > 0.8) this.thump(0.18, 38, 14, 1.8, 0.8);
    this.noise('brown', 0.35 * d, 0.4, 0.9 * d, 2.6 * d, 0.7 * d, 'lowpass', 260, 45, 0.8);           // the rumble rolling back
    this.ticks(0.9 * d, Math.round(70 * s * s), 3.2 * d, 0.32, 500, 2600); this.ticks(1.4 * d, Math.round(40 * s * s), 3.0 * d, 0.2, 1500, 5200);        // clods and stones coming down
  },
  detonate() {                   // ammunition cook-off: huge, long, rolling
    this.noise('white', 0, 0.001, 0.02, 0.22, 1.0, 'highpass', 800, 300, 0.5);
    this.noise('brown', 0, 0.004, 0.2, 2.6, 1.0, 'lowpass', 1900, 55, 0.7);
    this.noise('brown', 0.1, 0.1, 0.4, 2.2, 0.8, 'lowpass', 700, 70, 0.8);
    this.thump(0, 70, 20, 1.5, 1.0); this.thump(0.18, 55, 18, 1.1, 0.8); this.modal(0.02, 90, 9, 0.5, 1.4, 8); this.ticks(0.1, 38, 2.4, 0.4, 900, 5000);
  },
  frag() { this.noise('white', 0, 0.001, 0.003, 0.02, 0.22, 'bandpass', 3000 + Math.random() * 3500, 2000, 5); },
  kill() { this.noise('brown', 0, 0.003, 0.02, 0.22, 0.55, 'lowpass', 260, 90, 0.7); this.thump(0, 95, 48, 0.2, 0.45); },
  jet() {                        // shaped-charge jet: sharp crack + hissing needle
    this.noise('white', 0, 0.001, 0.01, 0.12, 1.0, 'highpass', 2000, 900, 0.6);
    this.noise('white', 0, 0.01, 0.06, 0.4, 0.6, 'bandpass', 4200, 900, 2.5);
    this.noise('brown', 0, 0.002, 0.03, 0.4, 0.8, 'lowpass', 800, 90, 0.8); this.thump(0, 110, 36, 0.28, 0.7);
  },
  land() {                       // heavy turret hitting the ground
    this.noise('brown', 0, 0.002, 0.05, 0.9, 1.0, 'lowpass', 500, 55, 0.8);
    this.thump(0, 66, 26, 0.7, 1.0); this.modal(0, 180, 9, 0.5, 1.1, 10); this.ticks(0.05, 22, 1.0, 0.35, 1000, 5000);
  },
  clank(r) {                     // a torn-off piece of sheet metal hits the floor (r = its size in m)
    const k = clamp(r * 2, 0.15, 1.2); this.modal(0, 1150 / (0.45 + k), 7, 0.10 + 0.22 * k, 0.12 + 0.30 * k, 18); this.ticks(0.02, 4, 0.22, 0.06 + 0.06 * k, 1800, 6000);
  },
  fireStart() {                  // crackling blaze bed (looped brown noise through a low-pass)
    if (!this.ok() || this.fireNode) return; const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; const g = c.createGain(); g.gain.value = 0.0001;
    s.connect(f); f.connect(g); g.connect(this.bus); s.start(); g.gain.setTargetAtTime(0.22, c.currentTime, 0.6); this.fireNode = s; this.fireGain = g;
  },
  fireStop() { if (!this.fireNode) return; const c = this.ctx; this.fireGain.gain.setTargetAtTime(0.0001, c.currentTime, 0.25); const n = this.fireNode; setTimeout(() => { try { n.stop(); } catch (e) { } }, 900); this.fireNode = null; },
  firePop(dt) { if (!this.fireNode) return; this.popT -= dt; if (this.popT <= 0) { this.popT = 0.05 + Math.random() * 0.14; this.noise('white', 0, 0.001, 0.003, 0.02 + Math.random() * 0.04, 0.1 + Math.random() * 0.18, 'bandpass', 800 + Math.random() * 3200, 600, 3); } }
};

/* -------------------------------- helpers ------------------------------------ */
function toast(msg, ms = 1500) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(UI.toastT); UI.toastT = setTimeout(() => t.classList.remove('on'), ms); }
function setRangeFill(el) { const p = (el.value - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
/* volume: the slider next to the sound button (it stays in the corner during a replay) and the - / = keys; remembered in this browser */
const VOL_KEY = 'armorlab.volume';
function volLoad() { try { const v = parseFloat(localStorage.getItem(VOL_KEY)); if (isFinite(v)) return clamp(v, 0, 1); } catch (e) { } return 1; }
function volSave() { try { localStorage.setItem(VOL_KEY, SFX.vol.toFixed(2)); } catch (e) { } }
function volUI() {
  const s = $('#sVol'); if (!s) return; const p = Math.round(SFX.vol * 100);
  s.value = p; setRangeFill(s); $('#vVol').textContent = p + '%';
  $('#btnSnd').textContent = '音效 ' + (SFX.on ? '开' : '关'); s.parentNode.classList.toggle('mute', !SFX.on);
}
function setVolume(v, preview) {
  SFX.setVol(v); if (!SFX.on && SFX.vol > 0) SFX.on = true;      // turning it up un-mutes, as in any player
  SFX.init(); SFX.apply(); volUI(); volSave();
  if (preview && SFX.ok()) SFX.clank(0.3);      // one short clank at the new level
}
function volHint() {      // a replay hides the top bar but leaves the sound buttons in the corner: light them up there; otherwise a toast
  if (REPLAY.active) { const t = $('.topr'); t.classList.add('hot'); clearTimeout(UI.volT); UI.volT = setTimeout(() => t.classList.remove('hot'), 1200); }
  else toast(SFX.on ? '音量 ' + Math.round(SFX.vol * 100) + '%' : '音效 关', 900);
}
function fmtT(t) { return t.toFixed(2) + ' s'; }

/* ------------------------------- armour mode ---------------------------------- */
function updateOverlayUniforms() {
  const sh = APP.shell, rg = shellAtRange(sh, APP.range);
  U.ovPen.value = rg.pen; U.ovCal.value = sh.cal; U.ovNorm.value = sh.norm; U.ovR0.value = sh.rico[0]; U.ovR1.value = sh.rico[1];
  U.ovType.value = sh.type === 'fire' ? 7 : sh.type === 'hesh' ? 6 : sh.breach ? 3 : sh.type === 'pig' ? 5 : sh.type === 'blunt' ? 4 : sh.type === 'heat' ? 1 : sh.type === 'he' ? 2 : 0;
  U.ovDive.value = sh.attack && sh.attack !== 'direct' ? sh.dive : 0;
}
function setMode(m) {
  APP.mode = m;
  $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  if (m === 'xray') { setXrayGoal(1); U.ovMode.value = 0; }
  else if (m === 'armor') { setXrayGoal(0); U.ovMode.value = 1; updateOverlayUniforms(); }
  else { setXrayGoal(0); U.ovMode.value = 0; }
  $('#legend').style.display = m === 'armor' ? 'flex' : 'none';
  { const eraOn = !$('#cEra') || $('#cEra').checked; for (const k in TANK.eraMeshes) TANK.eraMeshes[k].visible = eraOn && m !== 'armor'; }
  HOVER.key = '';
}
/* ammunition groups of the selector tabs: gun rounds (keys 1-8), missiles & rockets, bombs & the iron lump (Shift+1-5 for the rounds after the first 8) */
const SH_GROUPS = [{ g: 'gun', cn: '炮弹' }, { g: 'msl', cn: '导弹 · 火箭' }, { g: 'uav', cn: '无人机' }, { g: 'air', cn: '航弹 · 炮兵' }, { g: 'misc', cn: '其他' }];
function shGroup(sh) { const c = sh.cat; return !c ? 'gun' : c === '导弹' || c === '火箭弹' ? 'msl' : c === '无人机' ? 'uav' : c === '航弹' || c === '炮兵' ? 'air' : 'misc'; }
function shKey(i) { return i < 8 ? String(i + 1) : i < 17 ? '⇧' + (i - 7) : i === 17 ? '⇧0' : ''; }      // ([ ] steps through all of them)
function showShellGroup(g) {
  $$('#shtabs button').forEach(b => b.classList.toggle('on', b.dataset.g === g));
  $$('#shells .card').forEach(c => c.classList.toggle('off', c.dataset.g !== g));
}
function selectShell(i) {
  const sh = SHELLS[i]; if (!sh) return; APP.shell = sh;
  $$('#shells .card').forEach(c => c.classList.toggle('on', +c.dataset.i === i));
  showShellGroup(shGroup(sh));
  renderStat(); updateOverlayUniforms(); HOVER.key = '';
  toast('弹种: ' + sh.short + ' · ' + sh.gun);
}
function renderStat() {
  const sh = APP.shell, rg = shellAtRange(sh, APP.range), tbl = penTable(sh), pig = sh.type === 'pig', blunt = sh.type === 'blunt' || pig, hesh = sh.type === 'hesh', fire = sh.type === 'fire';
  const penLab = sh.breach ? (sh.attack === 'mine' ? '贴身爆炸可炸穿' : '接触爆炸可炸穿') : pig ? '可冲塞穿透 (正撞)' : blunt ? '可砸穿 (法向)' : hesh ? '可碎甲 (均质钢板)' : fire ? '穿透' : '当前距离穿深';
  const fuze = sh.fuze > 0 ? (sh.fuze * 1000).toFixed(1) + ' ms' : sh.type === 'hesh' ? '弹底 (压扁后起爆)' : sh.type === 'fire' ? '布条明火' : sh.attack === 'mine' ? '压发' : sh.type === 'heat' ? '触发' : sh.type === 'he' ? '瞬发 (触发)' : '—';
  $('#stat').innerHTML = `<div class="t">${sh.short} · ${sh.cn}</div><div class="g">${sh.gun}</div>
    <table><tr><th>距离</th>${tbl.map(r => `<th>${r.r}</th>`).join('')}</tr><tr class="cur"><td>${sh.breach ? '炸穿 mm' : pig ? '冲穿 mm' : blunt ? '砸穿 mm' : hesh ? '碎甲 mm' : fire ? '— (燃烧)' : '穿深 mm'}</td>${tbl.map(r => `<td>${Math.round(r.pen)}</td>`).join('')}</tr>
    <tr><td>速度 m/s</td>${tbl.map(r => `<td style="color:#8a949c">${Math.round(r.v)}</td>`).join('')}</tr></table>
    <div class="kv"><span>${penLab}</span><span style="color:var(--acc2)">${Math.round(rg.pen)} mm</span><span>弹道</span><span>${attackText(sh)}</span><span>${blunt ? '质量 / 尺寸' : '弹重 / 口径'}</span><span>${sh.mass} kg / ${sh.cal} mm</span>${blunt ? `<span>动能 / ${pig ? '撞击速度' : '落速'}</span><span>${(0.5 * sh.mass * rg.v * rg.v / 1e6).toFixed(pig ? 0 : 1)} MJ / ${Math.round(rg.v)} m/s</span>` : ''}${pig ? `<span>动量</span><span>${(sh.mass * rg.v / 1e5).toFixed(1)}×10⁵ N·s</span>` : ''}<span>装药</span><span>${sh.fill > 0 ? sh.fill + ' kg TNT当量' : '— (无)'}</span><span>引信</span><span>${fuze}</span><span>法线化 / 跳弹角</span><span>${sh.type === 'he' ? '— (接触即爆)' : sh.type === 'fire' ? '— (一碰就碎)' : sh.type === 'pig' ? '— / 不跳弹 (斜面上沿板面抹开)' : sh.norm + '° / ' + sh.rico[0] + '-' + sh.rico[1] + '°'}</span></div>
    <div class="d">${sh.desc}</div>`;
}

/* ------------------------------ hover analysis -------------------------------- */
function buildHoverGizmo() {
  const g = HOVER.group = new Group(); g.visible = false; g.renderOrder = 20; APP.scene.add(g);
  const mk = (n) => { const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3)); return geo; };
  const lm = (c) => new LineBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false });
  g.userData.ring = new Line(mk(49), lm(0x58d66a));
  g.userData.nrm = new Line(mk(2), lm(0xffffff));
  g.userData.dir = new Line(mk(2), lm(0x58d66a));
  g.userData.arc = new Line(mk(20), lm(0xffffff));
  g.userData.path = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
  for (const k of ['ring', 'nrm', 'dir', 'arc', 'path']) { g.userData[k].renderOrder = 20; g.userData[k].frustumCulled = false; g.add(g.userData[k]); }
  g.userData.aim = sfAimReticle(); g.add(g.userData.aim);                // holographic reticle on the plate (71_scifi_fx.js); the thin ring stays as its outline
}
const VCOL = { ok: 0x58d66a, warn: 0xffc233, bad: 0xff5a48, rico: 0xa58bff };
const _uiZ = new Vector3(0, 0, 1);
function updateGizmo(e, d) {
  const g = HOVER.group, p = e.point, n = e.nIn, vc = VCOL[verdictClass(e.verdict)];
  g.visible = true;
  const ring = g.userData.ring, [u, v] = perpBasis(n), R = clamp(e.rg ? 0.07 + SHELLS.indexOf(APP.shell) * 0.0 + APP.shell.cal / 1500 : 0.1, 0.06, 0.14);
  const pos = ring.geometry.attributes.position;
  for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU; pos.setXYZ(i, p.x + (u.x * Math.cos(a) + v.x * Math.sin(a)) * R + n.x * 0.01, p.y + (u.y * Math.cos(a) + v.y * Math.sin(a)) * R + n.y * 0.01, p.z + (u.z * Math.cos(a) + v.z * Math.sin(a)) * R + n.z * 0.01); }
  pos.needsUpdate = true; ring.material.color.setHex(vc);
  const aim = g.userData.aim; aim.position.copy(p).addScaledVector(n, 0.012); aim.quaternion.setFromUnitVectors(_uiZ, n); aim.scale.setScalar(R * 2.6); aim.material.uniforms.uCol.value.setHex(vc);
  const set2 = (line, a, b) => { const q = line.geometry.attributes.position; q.setXYZ(0, a.x, a.y, a.z); q.setXYZ(1, b.x, b.y, b.z); q.needsUpdate = true; };
  set2(g.userData.nrm, p, p.clone().addScaledVector(n, 0.55));
  set2(g.userData.dir, p, p.clone().addScaledVector(d, APP.shell.attack && APP.shell.attack !== 'direct' ? -3.2 : -0.9)); g.userData.dir.material.color.setHex(vc);      // a dive attack: the long line shows where it comes down from
  // arc between normal and reversed direction
  const a0 = n.clone(), a1 = d.clone().negate(), ang = a0.angleTo(a1), q = g.userData.arc.geometry.attributes.position;
  const ax = new Vector3().crossVectors(a0, a1); if (ax.lengthSq() > 1e-8) { ax.normalize(); for (let i = 0; i < 20; i++) { const t = i / 19, pt = a0.clone().applyAxisAngle(ax, ang * t).multiplyScalar(0.34).add(p); q.setXYZ(i, pt.x, pt.y, pt.z); } q.needsUpdate = true; }
  // straight-line preview behind the plate (X-ray only)
  const path = g.userData.path, show = APP.xray > 0.5 && e.segs && e.segs.length;
  path.visible = !!show;
  if (show) {
    const pts = [], cols = [], o = p.clone().addScaledVector(d, -e.dist);
    const seg = (t0, t1, c) => { const a = o.clone().addScaledVector(d, t0), b = o.clone().addScaledVector(d, t1); pts.push(a.x, a.y, a.z, b.x, b.y, b.z); cols.push(...c, ...c); };
    seg(e.first.t0, e.first.t1, [1, 0.35, 0.2]);
    let last = e.first.t1;
    for (const s of e.segs) { if (s.t0 > last + 0.001) seg(last, s.t0, [1, 0.8, 0.3]); seg(s.t0, s.t1, s.kind === 'plate' ? [1, 0.3, 0.2] : [0.3, 0.9, 1.0]); last = Math.max(last, s.t1); }
    seg(last, last + 0.8, [1, 0.8, 0.3]);
    path.geometry.dispose(); const gg = new BufferGeometry(); gg.setAttribute('position', new Float32BufferAttribute(pts, 3)); gg.setAttribute('color', new Float32BufferAttribute(cols, 3)); path.geometry = gg;
  }
}
function drawDiagram(cv, e) {
  const ctx = cv.getContext('2d'), W = cv.width, Hh = cv.height; ctx.clearRect(0, 0, W, Hh);
  const cx = W / 2, cy = Hh / 2, th = e.th * DEG, tw = clamp(8 + e.Tn / 300 * 54, 10, 62);
  const vcl = { ok: '#58d66a', warn: '#ffc233', bad: '#ff5a48', rico: '#a58bff' }[verdictClass(e.verdict)];
  ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(0, 0, W, Hh);
  // plate
  const px = cx - tw / 2;
  const gr = ctx.createLinearGradient(px, 0, px + tw, 0); gr.addColorStop(0, '#6d7479'); gr.addColorStop(1, '#41474b');
  ctx.fillStyle = gr; ctx.fillRect(px, 10, tw, Hh - 20); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.strokeRect(px + .5, 10.5, tw - 1, Hh - 21);
  // hatch
  ctx.strokeStyle = 'rgba(255,255,255,.08)'; for (let y = 14; y < Hh - 10; y += 6) { ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + tw, y + 4); ctx.stroke(); }
  // normal
  ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(8, cy); ctx.lineTo(W - 8, cy); ctx.stroke(); ctx.setLineDash([]);
  // shell line
  const L = 110, dx = Math.cos(th), dy = Math.sin(th) * -1;
  const x0 = cx - dx * L, y0 = cy - dy * L, x1 = cx + dx * L, y1 = cy + dy * L;
  ctx.strokeStyle = vcl; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(cx - dx * (tw / 2) / Math.max(Math.cos(th), .05) * 1, cy - dy * (tw / 2) / Math.max(Math.cos(th), .05)); ctx.stroke();
  // LOS inside plate
  const los = (tw / 2) / Math.max(Math.cos(th), 0.05);
  ctx.strokeStyle = '#ff5a48'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(cx - dx * los, cy - dy * los); ctx.lineTo(cx + dx * los, cy + dy * los); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx + dx * los, cy + dy * los); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.lineWidth = 1;
  // arrow head
  ctx.fillStyle = vcl; const ax = cx - dx * (tw / 2 + 14) / Math.max(Math.cos(th), .05); const ay = cy - dy * (tw / 2 + 14) / Math.max(Math.cos(th), .05);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(Math.atan2(dy, dx)); ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-4, -4); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill(); ctx.restore();
  // angle arc
  ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(px, cy, 26, Math.PI - th, Math.PI, false); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = '11px Consolas,monospace'; ctx.fillText(Math.round(e.th) + '°', px - 54, cy - 8);
  ctx.fillStyle = '#d4dae0'; ctx.fillText('T ' + Math.round(e.Tn) + ' mm', px + tw + 6, 24);
  ctx.fillStyle = '#ff9a8c'; ctx.fillText('LOS ' + Math.round(e.los) + ' mm', px + tw + 6, Hh - 12);
}
function updateHover() {
  const A = APP, H = HOVER, tip = $('#hover'), ret = $('#reticle'), lab = $('#anglelabel');
  const hide = () => { tip.style.display = 'none'; ret.style.display = 'none'; lab.style.display = 'none'; if (H.group) H.group.visible = false; H.e = null; };
  const gun = GUN.on;                                               // the firing mode: the reticle in the middle of the sight is the pointer (82_gunner.js)
  if (REPLAY.active || (!gun && (!H.mouse.inside || (RIG.drag && RIG.drag.moved))) || (gun && (RIG.override || GUN.busy))) { hide(); return; }
  const nd = gun ? new Vector2(0, 0) : new Vector2(H.mouse.x / A.width * 2 - 1, -(H.mouse.y / A.height) * 2 + 1);
  H.ray.setFromCamera(nd, A.camera);
  let o = H.ray.ray.origin.clone(); const d = H.ray.ray.direction.clone();
  if (gun) { const nr = gunNear(o, d); if (!nr) { hide(); return; } o = nr.o; }      // km away: the line starts near the vehicle (the hit tests reach 120 / 400 m)
  const ray = shotRay(o, d, A.shell);                             // top attack / rocket / bomb / iron lump: their own line down onto the aimed point
  const e = ray && analyzeRay(ray.o, ray.d, A.shell, A.range);
  if (!e) { if (!nearHover(o, d, ray)) hide(); return; }          // the ground beside the vehicle: a near miss
  H.e = e; H.o = o; H.d = d;                                        // the camera ray: fireShot turns it into the munition's line again
  updateGizmo(e, ray.d);
  const key = [e.solid.id, e.era ? 1 : 0, Math.round(e.th), Math.round(e.los), A.shell.id, A.range, e.verdict, e.behind.length, Math.round(e.pr * 100), Math.round(e.pen)].join('|');
  if (key !== H.key) {
    H.key = key;
    const vc = verdictClass(e.verdict), margin = e.pen - e.req;
    const behind = e.behind.slice(0, 7).map(b => b.kind === 'plate' ? `<b>${b.cn}</b> ${Math.round(b.t)}mm` : `<span class="m">${b.cn}</span>`).join(' → ');
    tip.innerHTML = `<div class="hh"><span>${e.solid.cn}</span><small>${e.era ? 'Relikt ERA + ' : ''}${e.solid.type === 'composite' ? '复合装甲' : e.solid.type === 'cast' ? '铸钢' : e.solid.kind === 'soft' ? '行走机构/薄板' : e.solid.type === 'thin' ? (e.solid.group === 'internal' ? '内部隔板' : '薄板 / 附件') : '轧制均质钢'}</small></div>
      <canvas width="232" height="84"></canvas>
      <div class="rows">
        <div class="r"><span>几何厚度 (垂直)</span><b>${Math.round(e.Tn)} mm${e.qf !== 1 ? ' ×' + e.qf.toFixed(2) : ''}</b></div>
        <div class="r"><span>入射角 θ</span><b>${e.th.toFixed(1)}°</b></div>
        <div class="r"><span>视线厚度 LOS</span><b>${Math.round(e.los)} mm</b></div>
        ${A.shell.attack && A.shell.attack !== 'direct' ? `<div class="r"><span>弹道</span><b>${attackText(A.shell)}</b></div>` : ''}
        <div class="r"><span>${A.shell.breach ? '需要炸穿 (法向厚度)' : A.shell.type === 'pig' ? '需要冲穿 (法向厚度，斜面上只有法向速度起作用)' : A.shell.type === 'blunt' ? '需要砸穿 (视线厚度)' : '需要穿深 (含法线化/过匹配)'}</span><b style="color:#ffd9a0">${Math.round(e.req)} mm</b></div>
        ${e.era ? `<div class="r"><span>Relikt 反应装甲 (触发率 ${Math.round(e.era.trig * 100)}%)</span><b style="color:#ffb35a">${Math.round(e.pen0)} → ${Math.round(e.pen)} mm</b></div>` : ''}
        <div class="r"><span>${A.shell.short}${A.shell.attack && A.shell.attack !== 'direct' ? '' : ' @ ' + A.range + ' m'}${e.era ? ' (ERA 后)' : ''}</span><b style="color:#9fe3ff">${Math.round(e.pen)} mm</b></div>
        <div class="r"><span>穿透余量</span><b style="color:${margin >= 0 ? '#58d66a' : '#ff5a48'}">${margin >= 0 ? '+' : ''}${Math.round(margin)} mm</b></div>
      </div>
      <div class="bar" title="跳弹概率"><i style="width:${Math.round(e.pr * 100)}%"></i></div>
      <div class="rows" style="padding-top:0"><div class="r" style="border:0"><span>跳弹概率</span><b style="color:var(--rico)">${Math.round(e.pr * 100)}%</b></div></div>
      <div class="verdict v-${vc}">${A.shell.type === 'hesh' ? ({ pen: '可崩落内壁 (碎甲)', pen_rico: '可碎甲 · 可能滑开', nopen: '无法碎甲', nopen_rico: '无法碎甲 · 易滑开', rico: '极可能滑开' })[e.verdict] || verdictText(e.verdict) : A.shell.type === 'fire' ? '打不穿 — 只在外面燃烧' : verdictText(e.verdict)}</div>
      ${behind ? `<div class="behind">击穿后路径: ${behind}</div>` : ''}
      <div class="hint">${A.shell.launch === 'drop' ? '点击投放' : '点击开火'} · 进入慢动作穿透模拟</div>`;
    drawDiagram($('canvas', tip), e);
  }
  if (gun) { tip.style.display = 'none'; ret.style.display = 'none'; lab.style.display = 'none'; return; }      // the sight shows its own readout
  tip.style.display = 'block'; ret.style.display = 'block';
  ret.style.left = H.mouse.x + 'px'; ret.style.top = H.mouse.y + 'px';
  ret.style.borderColor = ({ ok: '#58d66a', warn: '#ffc233', bad: '#ff5a48', rico: '#a58bff' })[verdictClass(e.verdict)];
  const tw = tip.offsetWidth, th = tip.offsetHeight; let x = H.mouse.x + 26, y = H.mouse.y + 16;
  if (x + tw > A.width - 8) x = H.mouse.x - tw - 26; if (y + th > A.height - 8) y = A.height - th - 8; if (y < 60) y = 60;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
  // angle label near the hit point
  const sp = e.point.clone().project(A.camera); lab.style.display = 'block'; lab.style.left = ((sp.x + 1) / 2 * A.width) + 'px'; lab.style.top = ((1 - sp.y) / 2 * A.height) + 'px'; lab.textContent = Math.round(e.th) + '°';
}

/** hovering the ground beside the vehicle: where the round comes down and roughly what a burst there does (the replay plays it out, 61_sim.js near miss) */
function nearHover(o, d, ray) {
  const A = APP, H = HOVER, tip = $('#hover'), ret = $('#reticle'), lab = $('#anglelabel'), sh = A.shell, dive = !!(sh.attack && sh.attack !== 'direct');
  const p = dive ? ray && ray.aim : (vsGroundHit(o, d) || {}).p;
  if (!p) return false;
  const dist = vsHullDist(p); if (dist > VS_NEAR_MAX) return false;
  H.e = { near: true, p, dist }; H.o = o; H.d = d; if (H.group) H.group.visible = false;
  const W = sh.fill, boom = W > 0, Z = dist / Math.cbrt(Math.max(W, 0.05));               // scaled distance (m / kg^1/3)
  const fx = sh.type === 'pig' ? (dist < 3 ? '600 MJ 砸进地面：砸出一个坑，泥土和碎肉泼向车辆，近处的附件会被打坏' : '600 MJ 砸进地面：砸出一个坑，泥土和碎肉溅向车辆') : !boom ? '动能弹落地 — 伤不到车辆' : Z < 0.9 ? '贴身爆炸：可能炸开薄的车底 / 顶甲，冲击波伤及乘员；附件和履带大多被毁' : Z < 2.2 ? '冲击波和破片会打坏附件、观瞄和履带，薄板可能被破片击穿' : Z < 5 ? '破片会打坏外部附件和观瞄，主装甲无碍' : '较远：零星破片，基本没有毁伤';
  const key = 'near|' + sh.id + '|' + Math.round(dist * 2) + '|' + VS.on;
  if (key !== H.key) {
    H.key = key;
    tip.innerHTML = `<div class="hh"><span>近失弹 · 落在地面</span><small>${dive ? attackText(sh) : '直射落点'}</small></div>
      <div class="rows">
        <div class="r"><span>落点距车体</span><b>${dist.toFixed(1)} m</b></div>
        ${boom ? `<div class="r"><span>装药 (TNT 当量)</span><b style="color:#ffd9a0">${W >= 10 ? Math.round(W) : W.toFixed(1)} kg</b></div><div class="r"><span>比例距离</span><b>${Z.toFixed(2)} m/kg<sup>⅓</sup></b></div>` : ''}
      </div>
      <div class="verdict v-${boom && Z < 2.2 ? 'warn' : 'bad'}">${fx}</div>
      <div class="hint">${sh.launch === 'drop' ? '点击投放' : '点击开火'} · 近失弹${boom ? '落地爆炸' : ''}${VS.on ? ' · 毁伤会累积' : ''}</div>`;
  }
  if (GUN.on) { tip.style.display = 'none'; ret.style.display = 'none'; lab.style.display = 'none'; return true; }
  tip.style.display = 'block'; ret.style.display = 'block'; lab.style.display = 'none';
  ret.style.left = H.mouse.x + 'px'; ret.style.top = H.mouse.y + 'px'; ret.style.borderColor = boom ? '#ffb35a' : '#9aa5ad';
  const tw = tip.offsetWidth, th = tip.offsetHeight; let x = H.mouse.x + 26, y = H.mouse.y + 16;
  if (x + tw > A.width - 8) x = H.mouse.x - tw - 26; if (y + th > A.height - 8) y = A.height - th - 8; if (y < 60) y = 60;
  tip.style.left = x + 'px'; tip.style.top = y + 'px';
  return true;
}

/* --------------------------------- firing ------------------------------------ */
function fireShot(o, d, opts = {}) {
  if (!o || !d) return;
  SFX.init();
  // the previous shot may still show a wreck (blown-off turret, burning): put the intact vehicle back FIRST, the new shot is simulated against it (the surface marks stay)
  if (REPLAY.active || TANK.blown || AFTER.active) { closeReplay(true); updateSolidsWorld(); updateModulesWorld(); }
  const ray = opts.raw ? { o, d } : shotRay(o, d, APP.shell); if (!ray) return;      // against the intact vehicle; raw: (o, d) is already the line of fire
  const seed = opts.seed !== undefined ? opts.seed : (Math.random() * 4e9) >>> 0;
  const rep = simulateShot({ o: ray.o, d: ray.d, shell: APP.shell, range: APP.range, seed });
  HOVER.lastShot = { o: o.clone(), d: d.clone() };
  rep.index = ++HOVER.nShots; rep.label = '#' + rep.index + ' ' + APP.shell.short;
  vsCommit(rep);                                                                       // cumulative damage: the next shot starts from what this one did (62_cumulative.js)
  REPLAY.history.push(rep); if (REPLAY.history.length > 8) REPLAY.history.shift();
  HOVER.group && (HOVER.group.visible = false);
  startReplay(rep);
  addHistChip(rep);
}
function addHistChip(rep) {
  const hist = $('#hist'); const tone = { kill: '#ff4a3a', pen: '#ffc233', bad: '#9aa5ad', rico: '#a58bff' }[rep.result.tone] || '#fff';
  $$('.chip', hist).forEach(c => c.classList.remove('on'));
  const chip = h('div', { class: 'chip on', title: rep.result.headline + ' · ' + rep.shell.cn, onclick: () => { startReplay(rep); $$('#hist .chip').forEach(x => x.classList.remove('on')); chip.classList.add('on'); } }, h('i', { style: { background: tone } }), rep.label + ' · ' + rep.result.headline);
  rep._chip = chip; hist.appendChild(chip);
  while (hist.children.length > 6) hist.firstChild.remove();
}

/* ------------------------------- replay UI ------------------------------------ */
function buildReplayUI(rep) {
  const tl = $('#tl'); $$('.mk', tl).forEach(m => m.remove());
  for (const e of rep.events) {
    if (!['impact', 'pen', 'burst', 'crewKO', 'detonate', 'turretBlow', 'fire', 'ricochet', 'noPen', 'modDead', 'jet', 'vent'].includes(e.kind)) continue;
    const cls = e.kind === 'crewKO' ? 'kill' : e.kind === 'detonate' || e.kind === 'turretBlow' || e.kind === 'vent' ? 'boom' : e.kind === 'pen' ? 'pen' : e.kind === 'burst' || e.kind === 'jet' ? 'burst' : e.kind === 'fire' ? 'fire' : e.kind === 'modDead' ? 'warn' : 'info';
    tl.appendChild(h('div', { class: 'mk ' + cls, style: { left: (e.T / rep.T_total * 100) + '%' }, title: e.text }));
  }
  $('#rp-title').textContent = rep.label + ' · ' + rep.shell.cn + ' @ ' + rep.range + ' m';
  $('#rp-log').innerHTML = ''; UI.logCount = 0; UI.logSeen = new Set();
  $('#rp-result').classList.remove('on');
  // modules panel
  const body = $('#rp-mods-body'); body.innerHTML = ''; UI.modRows = {};
  const sec = (t) => body.appendChild(h('div', { class: 'sec' }, t));
  const row = (m) => { const r = h('div', { class: 'mrow' }, h('span', { class: 'dot' }), h('span', { class: 'nm' }, m.cn), h('span', { class: 'st' }, '正常')); body.appendChild(r); UI.modRows[m.id] = { dot: r.children[0], st: r.children[2] }; };
  sec('乘 员'); TANK.modules.filter(m => m.type === 'crew').forEach(row);
  sec('弹 药'); TANK.modules.filter(m => m.type === 'ammo').forEach(row);
  sec('动 力 / 武 器'); TANK.modules.filter(m => ['engine', 'trans', 'breech', 'radiator'].includes(m.type)).forEach(row);
  sec('燃 油'); TANK.modules.filter(m => m.type === 'fuel').forEach(row);
  $('#rp-mods').style.display = 'block';
}
function modStatus(m, s) {
  if (m.gone) return ['脱落', '#8a949c'];
  if (m.type === 'crew') return s.dead ? ['阵亡', '#ff3a2a'] : s.wounded ? ['重伤', '#ffc233'] : ['正常', '#58d66a'];
  if (m.type === 'ammo') return s.vent ? ['泄爆', '#ff7a2a'] : s.dead ? ['殉爆', '#ff3a2a'] : s.rounds === 0 ? ['空', '#6f7a82'] : s.fire ? ['燃烧', '#ff7a2a'] : ['正常', '#58d66a'];     // (a rack that cooked off in an earlier shot: 殉爆, not merely empty)
  if (m.type === 'fuel') return s.fire ? ['起火', '#ff7a2a'] : s.wounded ? ['泄漏', '#ffc233'] : ['正常', '#58d66a'];
  return s.dead ? ['损毁', '#ff3a2a'] : s.fire ? ['起火', '#ff7a2a'] : s.wounded ? ['受损', '#ffc233'] : ['正常', '#58d66a'];
}
function onReplayTick(T, rep) {
  $('#tlFill').style.width = (T / rep.T_total * 100) + '%'; $('#tlHead').style.left = (T / rep.T_total * 100) + '%';
  const tau = rep.tauOfT(T);
  $('#rp-time').textContent = `T ${T.toFixed(2)} / ${rep.T_total.toFixed(1)} s`;
  // slow-motion indicator
  const sm = $('#slow'); const phys = rep.TofTau(tau + 1e-5) - rep.TofTau(tau); const k = phys > 0 ? 1e-5 / phys : 1;
  sm.style.display = T > 0.3 && T < rep.T_ball + 0.3 ? 'block' : 'none';
  sm.textContent = 'SLOW MOTION  ×' + (k >= 0.1 ? k.toFixed(2) : k.toExponential(1).replace('e-', 'e−'));
  REPLAY.slowmo = sm.style.display === 'block'; SFX.setSlow(REPLAY.slowmo);
  const launch = rep.shell.launch;                                 // gun report / rocket motor / the whistle of a falling bomb or lump
  if (T > 0.3 && UI.quietLaunch === rep) UI.quietLaunch = null;                   // a shot followed from the gun sight was heard at the muzzle already (82_gunner.js)
  if (REPLAY.playing && !UI.firedAt && T < 0.25 && UI.quietLaunch !== rep) { UI.firedAt = true; launch === 'rocket' ? SFX.rocket() : launch === 'drop' ? SFX.whistle() : launch === 'drone' ? SFX.drone() : launch === 'throw' ? SFX.toss() : launch === 'none' ? 0 : SFX.fire(); }
  if (REPLAY.playing && !UI.whooshAt && T > 0.35 && T < 0.9) { UI.whooshAt = true; if (!launch) SFX.whoosh(); }
  if (T < 0.12) { UI.firedAt = false; UI.whooshAt = false; }
  const tbk = rep.turretBlow;
  if (tbk) { const tl = tbk.T + tbk.tl; if (REPLAY.playing && !UI.landed && T >= tl && T - tl < 0.4) { UI.landed = true; SFX.land(); } if (T < tbk.T) UI.landed = false; }
  // log
  const log = $('#rp-log');
  rep.events.forEach((e, i) => {
    if (e.T <= T && !UI.logSeen.has(i)) {
      UI.logSeen.add(i);
      if (e.kind === 'burn') {}
      const d = h('div', { class: e.cls }, h('span', { class: 't' }, e.T.toFixed(2) + 's'), e.text);
      log.appendChild(d); while (log.children.length > 9) log.firstChild.remove();
      if (REPLAY.playing && T - e.T < 0.3) sfxFor(e, rep);
    }
  });
  // reset log if scrubbed back
  if (UI.logSeen.size && rep.events.some((e, i) => UI.logSeen.has(i) && e.T > T + 0.05)) {
    UI.logSeen = new Set(); log.innerHTML = ''; rep.events.forEach((e, i) => { if (e.T <= T) { UI.logSeen.add(i); log.appendChild(h('div', { class: e.cls }, h('span', { class: 't' }, e.T.toFixed(2) + 's'), e.text)); } });
    while (log.children.length > 9) log.firstChild.remove();
  }
  // module panel
  for (const m of TANK.modules) {
    const tl = rep.timelines[m.id]; let s = tl[0]; for (let i = 1; i < tl.length; i++) { if (tl[i].T <= T) s = tl[i]; else break; }
    const [txt, col] = modStatus(m, s), r = UI.modRows[m.id]; if (r) { r.st.textContent = txt; r.st.style.color = col; r.dot.style.background = col; r.dot.style.color = col; }
  }
  // result card
  const rc = $('#rp-result');
  if (T >= Math.min(rep.T_total - 0.2, rep.T_ball + 1.2)) {
    if (!rc.classList.contains('on')) {
      const r = rep.result;
      rc.innerHTML = `<h2 class="t-${r.tone}">${r.headline}</h2>` + r.lines.map(l => `<p>${l}</p>`).join('')
        + (rep.cum && rep.cum.shots > 1 ? `<p class="cum">车况 · ${vsText(rep.cum)}</p>` : '')                     // cumulative damage: the vehicle after this shot (from the 2nd shot on)
        + `<p style="color:#7f8a92;margin-top:8px;font-size:11px">存活乘员 ${r.crewAlive}/${r.crewTotal} · ${rep.shell.short} @ ${rep.range} m · 种子 ${rep.seed.toString(16)}</p>`;
      rc.classList.add('on');
    }
  } else rc.classList.remove('on');
  $('#rpPlay').textContent = REPLAY.playing ? '⏸ 暂停' : '▶ 播放';
}
let _lastSfx = -1;
function sfxFor(e, rep) {
  if (!SFX.ok()) return;
  const sh = rep && rep.shell;
  if (sh && sh.type === 'blunt' && (e.kind === 'impact' || e.kind === 'noPen')) { if (e.kind === 'impact') (sh.mass < 50 ? SFX.impact() : SFX.crash()); return; }      // the iron lump / a stone: one huge dull blow; a cannonball rings
  if (sh && sh.type === 'fire' && e.kind === 'impact') { SFX.glass(); return; }
  if (e.kind === 'scab') { SFX.pen(); return; }
  if (sh && sh.type === 'pig' && (e.kind === 'impact' || e.kind === 'noPen' || e.kind === 'era')) { if (e.kind === 'impact') SFX.splat(); else if (e.kind === 'era') SFX.era(); return; }      // the pig: one colossal wet blow
  if (sh && e.kind === 'burst' && sh.fill >= 50) { SFX.megaBoom(Math.min(1, Math.cbrt(sh.fill / 476))); return; }                  // the heavy bombs
  if (sh && e.kind === 'burst' && sh.fill >= 20) { SFX.detonate(); return; }                                                         // an aircraft bomb going off
  if (e.kind === 'throw') { if (e.thud !== false) SFX.land(); return; }                                                                                   // the hull crashing down
  switch (e.kind) {
    case 'impact': SFX.impact(); break;
    case 'era': SFX.era(); break;
    case 'pen': SFX.pen(); break;
    case 'ricochet': SFX.rico(); break;
    case 'burst': SFX.boom(); break;
    case 'detonate': SFX.detonate(); break;
    case 'vent': SFX.boom(); SFX.rocket(); break;                  // the panels pop, then the roar of the flame jet
    case 'turretBlow': SFX.boom(); break;
    case 'jet': SFX.jet(); break;
    case 'crewKO': SFX.kill(); break;
    case 'noPen': SFX.impact(); break;
    case 'fire': SFX.fireStart(); break;
    case 'modDead': SFX.kill(); break;
  }
}

/* ---------------------------- floating labels ---------------------------------- */
const FLT_KINDS = { era: 'warn', impact: 'info', crewKO: 'kill', crewWound: 'warn', modDead: 'kill', modDmg: 'warn', detonate: 'boom', fire: 'fire', ricochet: 'warn', noPen: 'bad', pen: 'pen', burst: 'burst', turretBlow: 'boom', jet: 'burst', fuze: 'burst', attach: 'warn', vent: 'boom' };
const FLT = { pool: [], root: null };
function updateFloats() {
  const root = FLT.root; if (!root) return;
  let k = 0;
  if (REPLAY.active && REPLAY.rep) {
    const rep = REPLAY.rep, T = REPLAY.T, W = APP.width, Hh = APP.height, calls = HD.prof && HD.rep === rep && APP.xray > 0.3;
    for (const e of rep.events) {
      if (!e.pos || !FLT_KINDS[e.kind] || (e.kind === 'attach' && !e.lab)) continue;
      if (calls && (e.kind === 'pen' || e.kind === 'noPen' || e.kind === 'ricochet' || (e.kind === 'impact' && !(TANK.solidById[e.plate] && TANK.solidById[e.plate].era)))) continue;     // the plate callouts of 81_scifi_hud.js say it
      const age = T - e.T; if (age < 0 || age > 2.4) continue;
      if (k >= 9) break;
      const p = e.pos.clone().project(APP.camera); if (p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1) continue;
      let d = FLT.pool[k]; if (!d) { d = FLT.pool[k] = h('div', { class: 'flt' }); root.appendChild(d); }
      const cls = 'flt ' + FLT_KINDS[e.kind]; if (d.className !== cls) d.className = cls;
      const lab = e.lab || e.text; if (d.textContent !== lab) d.textContent = lab;
      d.style.display = 'block'; d.style.left = ((p.x + 1) / 2 * W) + 'px'; d.style.top = ((1 - p.y) / 2 * Hh - 14 - age * 26 - k * 25) + 'px'; d.style.opacity = String(Math.min(1, age * 6) * (1 - smoothstep(1.4, 2.4, age)));
      k++;
    }
  }
  for (let i = k; i < FLT.pool.length; i++) FLT.pool[i].style.display = 'none';
}

/* -------------------------------- init ---------------------------------------- */
function initUI() {
  brStateUI();
  FLT.root = h('div', { id: 'floats' }); $('#replay').appendChild(FLT.root); APP.onFrame.push(updateFloats); APP.onFrame.push((dt) => SFX.firePop(dt));
  hdInit(); Bus.on('replay:start', hdBuild); Bus.on('replay:tick', hdTick);           // tactical HUD: telemetry, penetration graph, lock-on, plate callouts (81_scifi_hud.js)
  // shells
  const sc = $('#shells'), tabs = $('#shtabs');
  for (const G of SH_GROUPS) tabs.appendChild(h('button', { 'data-g': G.g, onclick: () => showShellGroup(G.g) }, G.cn, h('small', {}, SHELLS.filter(s => shGroup(s) === G.g).length)));
  for (const G of SH_GROUPS) SHELLS.forEach((sh, i) => {
    if (shGroup(sh) !== G.g) return;
    const sub = sh.type === 'blunt' || sh.type === 'pig' || sh.type === 'fire' || sh.cat === '航弹' || sh.cat === '无人机' || sh.cat === '地雷' ? sh.mass + ' kg' : sh.cal + ' mm';
    sc.appendChild(h('div', { class: 'card' + (sh === APP.shell ? ' on' : ''), 'data-i': i, 'data-g': G.g, title: sh.cn + ' · ' + attackText(sh), onclick: () => selectShell(i) }, h('span', { class: 'k' }, shKey(i)), h('div', { class: 'ic', html: shellIcon(sh) }), h('div', { class: 'nm' }, sh.short), h('div', { class: 'cal' }, sub)));
  });
  showShellGroup(shGroup(APP.shell));
  // paint
  const sp = $('#selPaint'); Object.keys(PAINTS).forEach(k => sp.appendChild(h('option', { value: k }, PAINTS[k].cn)));
  sp.addEventListener('change', () => { applyPaint(sp.value); toast('涂装: ' + PAINTS[sp.value].cn); });
  $('#cEra').addEventListener('change', e => { setEraEnabled(e.target.checked); setMode(APP.mode); HOVER.key = ''; toast(e.target.checked ? '反应装甲已加装 (Relikt)' : '已拆除反应装甲 — 暴露复合装甲'); });
  $('#cSkirt').addEventListener('change', e => { setSkirts(e.target.checked); HOVER.key = ''; toast(e.target.checked ? '已加装侧裙板 (橡胶金属)' : '已拆除侧裙板'); });
  $('#cDirt').addEventListener('change', e => { U.dirt.value = e.target.checked ? 1 : 0; U.wear.value = e.target.checked ? 1 : 0.35; });
  $('#selQ').addEventListener('change', e => setQuality(e.target.value));
  $('#selVenue').addEventListener('change', e => { setVenue(e.target.value); toast(APP.venue === 'range' ? '场地: 室外靶场 · 白天' : '场地: 机库'); });
  Bus.on('venue', v => { $('#selVenue').value = v; });                                     // switched from elsewhere (ARMORLAB.setVenue / inspect)
  $('#cCum').addEventListener('change', e => { setCumulative(e.target.checked); toast(VS.on ? '累积毁伤: 开 — 之后每一发都打在已有的毁伤上' : '累积毁伤: 关 — 每发都打完好的车辆'); });
  vsUI();
  $('#selAmmo').addEventListener('change', e => { setAmmoLoad(e.target.value); HOVER.key = ''; toast('车内弹药: ' + AMMO_LOADS[APP.ammoLoad].cn + ' · ' + AMMO_LOADS[APP.ammoLoad].note, 3200); });
  $('#cAuto').addEventListener('change', e => { APP.autoRotate = e.target.checked; });
  // sliders
  const bind = (id, vid, fmtf, fn) => { const s = $(id), v = $(vid); const f = () => { v.textContent = fmtf(+s.value); setRangeFill(s); fn(+s.value); }; s.addEventListener('input', f); f(); return s; };
  bind('#sHull', '#vHull', x => x + '°', x => { APP.pose.g.hullYaw = x * DEG; APP.autoRotate = false; $('#cAuto').checked = false; });
  bind('#sPitch', '#vPitch', x => x + '°', x => { APP.pose.g.hullPitch = -x * DEG; });
  bind('#sTur', '#vTur', x => x + '°', x => { APP.pose.g.turretYaw = x * DEG; });
  bind('#sGun', '#vGun', x => x + '°', x => { APP.pose.g.gunElev = x * DEG; });
  bind('#sRange', '#vRange', x => x + ' m', x => { APP.range = x; renderStat(); updateOverlayUniforms(); HOVER.key = ''; if (GUN.on) gunPlace(true); });      // (the firing mode: the shooter walks out / in, 82_gunner.js)
  // cams
  $$('.cams button').forEach(b => b.addEventListener('click', () => {
    const y = APP.pose.g.hullYaw, R = RIG; R.gTarget.set(0, 1.25, 0.2);
    const map = { front: [y + 0.0, 0.14, 11], side: [y + PI / 2, 0.12, 12], rear: [y + PI, 0.16, 11], top: [y + 0.2, 1.38, 13] }[b.dataset.cam];
    // keep camera on the shortest arc
    let az = map[0]; const diff = ((az - R.gAz + PI) % TAU + TAU) % TAU - PI; R.gAz = R.gAz + diff; R.gEl = map[1]; R.gDist = map[2];
  }));
  $$('#modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#btnHelp').addEventListener('click', () => $('#help').classList.add('on')); $('#helpClose').addEventListener('click', () => $('#help').classList.remove('on'));
  $('#btnSnd').addEventListener('click', () => { SFX.on = !SFX.on; SFX.init(); SFX.apply(); volUI(); });
  const sVol = $('#sVol'); SFX.vol = volLoad(); volUI();
  sVol.addEventListener('input', () => setVolume(sVol.value / 100));
  sVol.addEventListener('pointerdown', () => { UI.volPtr = true; });
  sVol.addEventListener('change', () => { setVolume(sVol.value / 100, true); if (UI.volPtr) sVol.blur(); UI.volPtr = false; });      // after a drag the arrow keys go back to the replay
  $('#btnClear').addEventListener('click', afRepair);
  $('#btnRepair').addEventListener('click', afRepair);
  $('#rpAfter').addEventListener('click', showAftermath);
  // legend
  $('#legend').innerHTML = [['#2fd24a', '可击穿 (余量充足)'], ['#d6c21a', '临界'], ['#e8382a', '无法击穿'], ['#6a5cff', '易跳弹']].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('') + '<span style="color:#8a949c">· 按弹道方向 (直射沿视线，攻顶 / 落弹按俯冲角)、弹种与距离着色 (不含 ERA 折减，悬停可看 ERA 影响)</span>';
  // replay controls
  const spd = $('#rpSpd'); [0.1, 0.25, 0.5, 1, 2].forEach(v => spd.appendChild(h('button', { class: v === 1 ? 'on' : '', 'data-v': v, onclick: (ev) => { REPLAY.speed = v; $$('#rpSpd button').forEach(b => b.classList.toggle('on', +b.dataset.v === v)); } }, '×' + v)));
  $('#rpRestart').addEventListener('click', restartReplay);
  $('#rpPlay').addEventListener('click', toggleReplay);
  $('#rpStepB').addEventListener('click', () => stepReplay(-1)); $('#rpStepF').addEventListener('click', () => stepReplay(1));
  $('#rpClose').addEventListener('click', closeReplayUI);
  $('#rpAgain').addEventListener('click', () => { if (HOVER.lastShot) fireShot(HOVER.lastShot.o, HOVER.lastShot.d); });
  $('#rpCam').addEventListener('click', toggleCamMode);
  const tl = $('#tl'); let drag = false;
  const seek = (e) => { const r = tl.getBoundingClientRect(); const u = clamp((e.clientX - r.left) / r.width, 0, 1); REPLAY.playing = false; seekReplay(u * REPLAY.rep.T_total); onReplayTick(REPLAY.T, REPLAY.rep); };
  tl.addEventListener('pointerdown', e => { drag = true; tl.setPointerCapture(e.pointerId); seek(e); });
  tl.addEventListener('pointermove', e => { if (drag) seek(e); }); tl.addEventListener('pointerup', () => { drag = false; });
  Bus.on('replay:start', rep => { ammoVisual(rep.rounds); SFX.fireStop(); UI.firedAt = false; UI.whooshAt = false; $('#hud').classList.add('rp'); $('#replay').style.display = 'block'; requestAnimationFrame(() => $('#replay').classList.add('on')); $('#rp-top').style.display = 'block'; buildReplayUI(rep); $('#hint').style.opacity = 0; $('#left').style.opacity = 0.0; $('#right').style.opacity = 0.0; $('#left').style.pointerEvents = $('#right').style.pointerEvents = 'none'; $('#hover').style.display = 'none'; $$('#hist .chip').forEach(c => c.classList.toggle('on', rep._chip === c)); $('#rpCam').classList.toggle('on', REPLAY.auto); $('#rpCam').textContent = '运镜: ' + (REPLAY.auto ? '自动' : GUN.on ? '炮镜' : '自由'); onReplayTick(0, rep); });
  Bus.on('replay:tick', onReplayTick);
  Bus.on('replay:close', () => { ammoVisual(); if (!AFTER.active) SFX.fireStop(); SFX.setSlow(false); $('#hud').classList.remove('rp'); $('#replay').classList.remove('on'); setTimeout(() => { if (!REPLAY.active) { $('#replay').style.display = 'none'; } }, 520); $('#rp-mods').style.display = 'none'; $('#rp-top').style.display = 'none'; $('#slow').style.display = 'none'; $('#hint').style.opacity = 1; $('#left').style.opacity = 1; $('#right').style.opacity = 1; $('#left').style.pointerEvents = $('#right').style.pointerEvents = 'auto'; APP.fin.uniforms.uFlash.value = 0; APP.fin.uniforms.uCA.value = 0; setMode(APP.mode); });
  Bus.on('camuser', () => { if (REPLAY.active && REPLAY.auto && RIG.drag && RIG.drag.moved) { toggleCamMode(false); } });
  // pointer / click
  Bus.on('pointermove', e => { HOVER.mouse.x = e.clientX; HOVER.mouse.y = e.clientY; HOVER.mouse.inside = true; });
  Bus.on('pointerleave', () => { HOVER.mouse.inside = false; });
  Bus.on('pointerdown', e => { HOVER.mouse.x = e.clientX; HOVER.mouse.y = e.clientY; HOVER.mouse.inside = true; });
  Bus.on('click', e => { if (GUN.on) { if (!RIG.override) gunFire(); return; } if (REPLAY.active) return; HOVER.mouse.x = e.clientX; HOVER.mouse.y = e.clientY; updateHover(); if (HOVER.e) fireShot(HOVER.o, HOVER.d); });
  buildHoverGizmo();
  APP.onFrame.push(() => updateHover());
  // keyboard
  window.addEventListener('keydown', e => {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.key.length === 1 && !/[ ]/.test(e.key)) { }
    const k = e.key;
    if (e.target && e.target.id === 'sVol' && /^(Arrow|Page|Home|End)/.test(k)) return;      // the focused volume slider uses these itself
    if (gunKey(e)) return;                                                                      // G, and the firing mode's own keys (82_gunner.js)
    if ((k === '-' || k === '_' || k === '=' || k === '+') && !e.ctrlKey && !e.metaKey && !e.altKey) { setVolume(Math.round(SFX.vol * 10 + (k === '-' || k === '_' ? -1 : 1)) / 10, true); volHint(); return; }      // (Ctrl +/- stay the browser's zoom)
    if (e.shiftKey && /^Digit[0-9]$/.test(e.code || '')) { const d = +e.code.slice(5); selectShell(d === 0 ? 17 : 7 + d); return; }     // Shift+1-9, 0: the rounds after the first 8
    if (k === '[' || k === ']') { const n = SHELLS.length, i = SHELLS.indexOf(APP.shell); selectShell(((i + (k === ']' ? 1 : -1)) % n + n) % n); return; }     // step through all of them
    if (k >= '1' && k <= '8') { selectShell(+k - 1); return; }
    switch (k) {
      case 'x': case 'X': if (!REPLAY.active || REPLAY.aftermath) setMode(APP.mode === 'xray' ? 'exterior' : 'xray'); break;
      case 'a': case 'A': if (!REPLAY.active) setMode(APP.mode === 'armor' ? 'exterior' : 'armor'); break;
      case ' ': if (REPLAY.active) { e.preventDefault(); toggleReplay(); } break;
      case 'r': case 'R': if (e.shiftKey) afRepair(); else if (REPLAY.active) restartReplay(); break;
      case 'v': case 'V': if (REPLAY.active) showAftermath(); break;
      case 'ArrowLeft': if (REPLAY.active) { e.preventDefault(); stepReplay(-1); } break;
      case 'ArrowRight': if (REPLAY.active) { e.preventDefault(); stepReplay(1); } break;
      case 'c': case 'C': if (REPLAY.active) toggleCamMode(); break;
      case 'Escape': if ($('#help').classList.contains('on')) $('#help').classList.remove('on'); else if (REPLAY.active) closeReplayUI(); break;
      case 'f': case 'F': if (REPLAY.active) { if (HOVER.lastShot) fireShot(HOVER.lastShot.o, HOVER.lastShot.d); } else if (HOVER.e) fireShot(HOVER.o, HOVER.d); break;
      case 'm': case 'M': $('#btnSnd').click(); volHint(); break;
      case '?': case 'h': case 'H': $('#help').classList.toggle('on'); break;
    }
  });
  renderStat(); updateOverlayUniforms(); initGunner();
  setTimeout(() => toast('悬停装甲查看实时分析 · 点击开火', 3200), 600);
}
function closeReplayUI() { closeReplay(); }
/** jump to the end of the shot and show the damaged vehicle: X-ray off, free camera on the damage */
function showAftermath() {
  const R = REPLAY; if (!R.active) return;
  R.playing = false; seekReplay(R.rep.T_total); afEnterView(); onReplayTick(R.T, R.rep);
}
function toggleCamMode(force) {
  const R = REPLAY; R.auto = typeof force === 'boolean' ? force : !R.auto;
  if (R.auto) { RIG.override = RIG.override || { pos: APP.camera.position.clone(), target: RIG.target.clone(), fov: APP.camera.fov }; }
  else {
    // hand the current camera to the free orbit rig
    const c = APP.camera.position.clone(), t = RIG.override ? RIG.override.target.clone() : RIG.target.clone();
    RIG.gTarget.copy(t); RIG.target.copy(t); const off = c.clone().sub(t); RIG.gDist = RIG.dist = clamp(off.length(), RIG.minD, RIG.maxD);
    RIG.gAz = RIG.az = Math.atan2(off.x, off.z); RIG.gEl = RIG.el = Math.asin(clamp(off.y / Math.max(off.length(), 1e-3), -1, 1)); RIG.gFov = RIG.fov = APP.camera.fov;
    RIG.override = null;
  }
  $('#rpCam').classList.toggle('on', R.auto); $('#rpCam').textContent = '运镜: ' + (R.auto ? '自动' : GUN.on ? '炮镜' : '自由');
}
