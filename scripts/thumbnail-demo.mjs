/**
 * Renders the YouTube thumbnail (1280×720) from the README screenshots:
 *
 *   node scripts/thumbnail-demo.mjs          → docs/youtube-thumbnail.png
 *
 * Run `npm run demo:screenshots` first.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const shots = path.resolve("docs/screenshots");
const out = path.resolve(process.argv[2] ?? "docs/youtube-thumbnail.png");
const img = (name) => pathToFileURL(path.join(shots, name)).href;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:1280px;height:720px;overflow:hidden;font-family:"Segoe UI",system-ui,sans-serif;
    background:radial-gradient(circle at 18% 22%,#1f7a48 0%,#0d3a22 45%,#06180e 100%);color:#fff;position:relative}
  .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:40px 40px}
  .left{position:absolute;left:60px;top:64px;width:640px;z-index:3}
  .brand{display:flex;align-items:center;gap:14px;font-size:32px;font-weight:700}
  .logo{width:54px;height:54px;border-radius:14px;background:#22c55e;display:grid;place-items:center;font-size:32px}
  h1{font-size:82px;line-height:1;font-weight:900;letter-spacing:-.035em;margin-top:44px;text-shadow:0 6px 24px rgba(0,0,0,.35)}
  h1 em{font-style:normal;color:#4ade80}
  .sub{font-size:28px;font-weight:600;margin-top:26px;color:#d1fae5;line-height:1.3}
  .chips{display:flex;flex-wrap:wrap;gap:12px;margin-top:36px}
  .chip{font-size:21px;font-weight:700;padding:10px 18px;border-radius:999px;background:rgba(0,0,0,.25);border:2px solid rgba(255,255,255,.3);white-space:nowrap}
  .shot{position:absolute;border-radius:16px;overflow:hidden;box-shadow:0 30px 70px rgba(0,0,0,.55);border:3px solid rgba(255,255,255,.18);background:#fff}
  .shot img{width:100%;display:block}
  .impact{right:-170px;top:50px;width:640px;transform:perspective(1400px) rotateY(-14deg) rotateX(4deg)}
  .held{right:40px;bottom:44px;width:300px;height:142px;transform:rotate(-2deg);border:4px solid #ef4444;z-index:2;overflow:hidden}
  .held img{width:1500px;max-width:none;position:absolute;left:-884px;top:-294px}
  .stamp{position:absolute;right:62px;bottom:206px;transform:rotate(-6deg);background:#ef4444;color:#fff;font-weight:900;z-index:4;
    font-size:28px;padding:10px 22px;border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,.45);border:3px solid #fff;white-space:nowrap}
</style></head><body>
  <div class="grid"></div>
  <div class="shot impact"><img src="${img("03-impact.png")}"></div>
  <div class="shot held"><img src="${img("03-impact.png")}"></div>
  <div class="stamp">⚠ FAKE RECYCLING CAUGHT</div>
  <div class="left">
    <div class="brand"><div class="logo">♻</div>EPRFlow</div>
    <h1>Recycling<br><em>you can prove</em></h1>
    <div class="sub">India's EPR: targets from your data,<br>fraud checks on every certificate,<br>impact in verified tonnes</div>
    <div class="chips"><span class="chip">🕵️ Fraud checks</span><span class="chip">🤖 AI reading</span><span class="chip">♻ Impact in tonnes</span></div>
  </div>
</body></html>`;

// A file:// page may load file:// images; a page set from a string may not.
const dir = await mkdtemp(path.join(os.tmpdir(), "eprflow-thumb-"));
const file = path.join(dir, "thumbnail.html");
await writeFile(file, html);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(file).href, { waitUntil: "networkidle" });
await page.screenshot({ path: out });
await browser.close();
await rm(dir, { recursive: true, force: true });
console.log(`saved ${out}`);
