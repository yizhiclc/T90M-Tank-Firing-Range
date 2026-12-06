// Frame-exact video recorder for ARMOR LAB (headless Edge through the DevTools protocol + ffmpeg).
//
//   node tools/record.mjs <page.html> --scenes tools/record_scenes.js --out <folder> [options]
//
// options:
//   --only a,b,c        record only these scenes (by name); default all
//   --w 1920 --h 1080   video size        --fps 30        frame rate
//   --jpg 92            frame JPEG quality --crf 17       x264 quality (lower = better)
//   --frames <dir>      where the frame JPEGs go while a clip is made (default: <os tmp>/armorlab-rec)
//   --port N            remote-debugging port (random by default: several recorders can run in parallel)
//
// The page's clock is taken over before the app loads (performance.now + requestAnimationFrame): while a clip is recorded every video frame advances the
// clock by exactly 1/fps, runs ONE app frame and is screenshotted, so the clips play smoothly whatever a frame costs to render (a heavy aftermath frame just
// takes longer to make).  Between clips the page runs in real time again, so setup code may await ARMORLAB.inspect / settle as usual.
//
// Scenes file (evaluated in the page): window.REC_SCENES = [{ name, title, desc, dur, setup: async (A) => {}, tick: (A, t, k) => {} }, ...]
//   setup runs in real time before the clip; tick(A, t, k) runs before every frame (t = seconds into the clip); setting window.__recDur (seconds) from
//   setup or tick changes the clip length (e.g. once the replay length of a shot is known).  Each clip is written as <out>/<NN>_<name>.mp4 (H.264, yuv420p).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
let target = argv[0];
const opt = {}; for (let i = 1; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
if (!target || !opt.scenes || !opt.out) { console.log('usage: node tools/record.mjs <page.html> --scenes f.js --out dir [--only a,b --w 1920 --h 1080 --fps 30 --jpg 92 --crf 17 --frames dir --port N]'); process.exit(2); }
if (!/^https?:|^file:/i.test(target)) target = pathToFileURL(path.resolve(target)).href;
const W = +(opt.w || 1920), H = +(opt.h || 1080), FPS = +(opt.fps || 30), JPG = +(opt.jpg || 92), CRF = +(opt.crf || 17);
const PORT = +(opt.port || (9300 + Math.floor(Math.random() * 600)));
const FRAMES = opt.frames || path.join(os.tmpdir(), 'armorlab-rec');
const OUT = opt.out; fs.mkdirSync(OUT, { recursive: true });
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgerec-'));
const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio',
  '--no-first-run', '--no-default-browser-check', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', '--use-angle=d3d11', '--enable-gpu-rasterization',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));

// the clock takeover, installed before any page script runs
const HOOK = `(() => {
  const nRaf = window.requestAnimationFrame.bind(window), nCaf = window.cancelAnimationFrame.bind(window), nNow = performance.now.bind(performance);
  let manual = false, vt = 0, seq = 0; const q = new Map(), pend = new Map();
  performance.now = () => manual ? vt : nNow();
  window.requestAnimationFrame = (cb) => {
    if (manual) { const id = -(++seq); q.set(id, cb); return id; }
    const id = nRaf((ts) => { pend.delete(id); cb(ts); }); pend.set(id, cb); return id;
  };
  window.cancelAnimationFrame = (id) => { if (id < 0) q.delete(id); else { pend.delete(id); nCaf(id); } };
  window.__rec = {
    start() { if (manual) return; vt = nNow(); manual = true; for (const [id, cb] of pend) { nCaf(id); q.set(-(++seq), cb); } pend.clear(); },
    step(ms) { vt += ms; const run = [...q.values()]; q.clear(); for (const cb of run) { try { cb(vt); } catch (e) { console.error('frame error: ' + (e && e.stack || e)); } } },
    stop() { if (!manual) return; manual = false; const run = [...q.values()]; q.clear(); for (const cb of run) window.requestAnimationFrame(cb); },
    get manual() { return manual; }
  };
})();`;

let ws, id = 0; const pend = new Map(); const logs = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
async function getJson(u, tries = 80) { for (let i = 0; i < tries; i++) { try { const r = await fetch(u); return await r.json(); } catch (e) { await sleep(250); } } throw new Error('DevTools endpoint not reachable'); }
const evalJs = async (js, timeout = 600000) => {
  const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${js} \n})()`, awaitPromise: true, returnByValue: true, timeout });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const t0All = Date.now();
try {
  const tabs = await getJson(`http://127.0.0.1:${PORT}/json`);
  const tab = tabs.find(t => t.type === 'page') || tabs[0];
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.type; if (t === 'error' || t === 'warning') logs.push(`[${t}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' ')); }
    else if (m.method === 'Runtime.exceptionThrown') logs.push('[EXCEPTION] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: target });
  const deadline = Date.now() + 300000; let ready = false;
  while (Date.now() < deadline) { try { const r = await send('Runtime.evaluate', { expression: '!!(window.ARMORLAB && ARMORLAB.APP && ARMORLAB.APP.ready && ARMORLAB.APP.warmMs)', returnByValue: true }); if (r.result.value) { ready = true; break; } } catch (e) {} await sleep(500); }
  if (!ready) throw new Error('the app did not finish booting');
  await sleep(4000);                                                                                       // background warm-ups (marks, breakage) settle
  await evalJs(fs.readFileSync(opt.scenes, 'utf8'));
  const all = await evalJs('return window.REC_SCENES.map((s, i) => ({ i, name: s.name, title: s.title || s.name, desc: s.desc || "", dur: s.dur || 10 }))');
  const only = opt.only ? new Set(opt.only.split(',')) : null;
  const todo = only ? opt.only.split(',').map(n => all.find(s => s.name === n)).filter(Boolean) : all;      // (in the order given)
  const meta = [];
  for (const s of todo) {
    const tS = Date.now(), nn = String(s.i + 1).padStart(2, '0'), fdir = path.join(FRAMES, `${nn}_${s.name}`);
    fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });
    logs.length = 0;
    await evalJs(`window.__recDur = 0; window.__recInfo = ''; const S = window.REC_SCENES[${s.i}]; window.__recScene = S; if (S.setup) await S.setup(ARMORLAB); await ARMORLAB.settle(20);`);
    await evalJs('window.__rec.start()');
    let N = Math.round(s.dur * FPS), k = 0;
    for (; k < N; k++) {
      const d = await evalJs(`const S = window.__recScene, A = ARMORLAB; if (S.tick) S.tick(A, ${k} / ${FPS}, ${k}); window.__rec.step(${1000 / FPS}); return window.__recDur || 0;`);
      if (d > 0) N = Math.round(d * FPS);
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: JPG, optimizeForSpeed: true });
      fs.writeFileSync(path.join(fdir, `f_${String(k).padStart(5, '0')}.jpg`), Buffer.from(r.data, 'base64'));
    }
    const info = await evalJs('window.__rec.stop(); const S = window.__recScene; if (S.done) await S.done(ARMORLAB); return window.__recInfo || "";');
    const file = path.join(OUT, `${nn}_${s.name}.mp4`);
    // the JPEG frames are full-range BT.601: convert to the limited-range BT.709 every player / editor expects, and tag it
    const ff = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(fdir, 'f_%05d.jpg'),
      '-vf', 'scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', String(CRF),
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', file], { encoding: 'utf8' });
    if (ff.status !== 0) { console.log(`CLIP ${s.name} ffmpeg failed: ${ff.stderr}`); continue; }
    fs.rmSync(fdir, { recursive: true, force: true });
    const m = { file: path.basename(file), name: s.name, title: s.title, desc: s.desc, seconds: +(k / FPS).toFixed(2), frames: k, info, makeS: Math.round((Date.now() - tS) / 1000) };
    meta.push(m); fs.writeFileSync(path.join(OUT, `.meta_${s.name}.json`), JSON.stringify(m));
    console.log(`CLIP ${m.file} ${m.seconds}s ${k} frames, made in ${m.makeS}s${info ? ' | ' + info : ''}` + (logs.length ? ' | console: ' + [...new Set(logs)].slice(-4).join(' / ').slice(0, 400) : ''));
  }
  console.log(`DONE ${meta.length} clips in ${Math.round((Date.now() - t0All) / 1000)}s`);
} catch (e) { console.log('ERROR', e.message); if (logs.length) console.log('CONSOLE:\n' + [...new Set(logs)].slice(-20).join('\n')); }
finally { try { ws && ws.close(); } catch (e) {} edge.kill(); await sleep(400); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
