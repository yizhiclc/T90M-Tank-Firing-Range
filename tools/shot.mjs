// Dependency-free headless-Edge screenshot tool for ARMOR LAB (drives Edge through the DevTools protocol).
//
//   node tools/shot.mjs <page.html | http-url> <out.png> [options]
//
// options (all optional):
//   --w 1280 --h 720        viewport size
//   --shots views.json      JSON array of {name, js, wait?, w?, h?} (w/h = per-shot viewport override): for each entry the JS is evaluated in the page (async allowed, e.g.
//                           "await ARMORLAB.inspect({view:'left',studio:true,ortho:true,orthoH:2.7,hud:false})") and a PNG named
//                           <out-without-.png>_<name>.png is written.
//   --eval "js" | --evalfile f.js   run JS once after boot (result printed as EVAL: ...). Runs BEFORE --shots.
//   --sw 1                  force software rendering (SwiftShader). Default: real GPU through ANGLE/D3D11 (much faster).
//   --timeout 240           seconds to wait for the app to finish booting (ARMORLAB.APP.ready)
//   --port N                remote-debugging port (random by default, so several instances can run in parallel)
//   --q medium              set quality before the first shot ('low'|'medium'|'high')
// Browser console errors / exceptions are printed at the end ("CONSOLE:").  Read the PNGs with the Read tool.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
let target = argv[0]; const out = argv[1];
if (!target || !out) { console.log('usage: node tools/shot.mjs <page.html|url> <out.png> [--w --h --shots f.json --eval js --evalfile f.js --sw 1 --timeout 240 --q medium]'); process.exit(2); }
if (!/^https?:|^file:/i.test(target)) target = pathToFileURL(path.resolve(target)).href;
const opt = {};
for (let i = 2; i < argv.length; i += 2) opt[argv[i].replace(/^--/, '')] = argv[i + 1];
const W = +(opt.w || 1280), H = +(opt.h || 720);
const PORT = +(opt.port || (9300 + Math.floor(Math.random() * 600)));
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => fs.existsSync(p));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'edgeprof-'));
const gpuFlags = opt.sw ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu-rasterization'];
const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, `--window-size=${W},${H}`, '--hide-scrollbars', '--mute-audio',
  '--no-first-run', '--no-default-browser-check', '--ignore-gpu-blocklist', '--enable-webgl', '--allow-file-access-from-files', ...gpuFlags,
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(u, tries = 80) { for (let i = 0; i < tries; i++) { try { const r = await fetch(u); return await r.json(); } catch (e) { await sleep(250); } } throw new Error('Edge DevTools endpoint not reachable'); }
let ws, id = 0; const pend = new Map(); const logs = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
try {
  const tabs = await getJson(`http://127.0.0.1:${PORT}/json`);
  const tab = tabs.find(t => t.type === 'page') || tabs[0];
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.type; if (t === 'error' || t === 'warning' || t === 'assert') logs.push(`[${t}] ` + m.params.args.map(a => a.value ?? a.description ?? '').join(' ')); }
    else if (m.method === 'Runtime.exceptionThrown') logs.push('[EXCEPTION] ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: target });
  const evalJs = async (js) => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{ ${js} \n})()`, awaitPromise: true, returnByValue: true, timeout: 180000 });
    if (r.exceptionDetails) return { error: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
    return r.result.value;
  };
  // wait for the app to finish booting
  const deadline = Date.now() + (+(opt.timeout || 240)) * 1000; let ready = false;
  while (Date.now() < deadline) {
    try { const r = await send('Runtime.evaluate', { expression: '!!(window.ARMORLAB && ARMORLAB.APP && ARMORLAB.APP.ready)', returnByValue: true }); if (r.result.value) { ready = true; break; } } catch (e) {}
    await sleep(500);
  }
  if (!ready) console.log('WARNING: app did not report ready within the timeout');
  const snap = async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  if (opt.q) await evalJs(`await ARMORLAB.inspect({quality:'${opt.q}'})`);
  if (opt.evalfile) opt.eval = fs.readFileSync(opt.evalfile, 'utf8');
  if (opt.eval) { const v = await evalJs(opt.eval); console.log('EVAL:', JSON.stringify(v)); }
  let curW = W, curH = H;
  if (opt.shots) {
    const list = JSON.parse(fs.readFileSync(opt.shots, 'utf8'));
    const prefix = out.replace(/\.png$/i, '');
    for (const s of list) {
      if (s.w && s.h) { await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: 1, mobile: false }); await sleep(400); }
      else if (W !== curW || H !== curH) { await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await sleep(400); }
      curW = s.w || W; curH = s.h || H;
      const v = await evalJs(s.js || '0'); if (v && v.error) console.log(`SHOT ${s.name} JS ERROR:`, v.error);
      await sleep(s.wait ?? 250);
      await snap(`${prefix}_${s.name}.png`); console.log('wrote', `${prefix}_${s.name}.png`);
    }
  } else { await evalJs('await ARMORLAB.settle(3)'); await snap(out); console.log('wrote', out); }
  if (logs.length) console.log('CONSOLE:\n' + [...new Set(logs)].slice(-40).join('\n'));
} catch (e) { console.log('ERROR', e.message); if (logs.length) console.log('CONSOLE:\n' + logs.slice(-40).join('\n')); }
finally { try { ws && ws.close(); } catch (e) {} edge.kill(); await sleep(400); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} process.exit(0); }
