/**
 * Records the EPRFlow demo film with Playwright: the waste problem → each feature → impact.
 * The app runs inside a matte "window"; a camera (a CSS transform on <body>) pans and zooms to
 * the element the narration is talking about, highlight boxes and callouts appear on the words
 * that mention them, and page loads are cut out. No login screens: sessions are created
 * off-camera and swapped in as cookies.
 *
 *   1. node scripts/narrate-demo.mjs     Edge neural voice + word times → demo/narration/
 *   2. AI_PROVIDER=fake npm run dev      database seeded with `npm run db:seed`
 *   3. node scripts/record-demo.mjs      → demo/eprflow-demo.webm + demo/timeline.json
 *   4. node scripts/render-demo.mjs      → docs/eprflow-demo.mp4 (cuts, captions, voice, music, SFX)
 *
 * Scene lengths follow the narration; without it every cue resolves at once and the film is a
 * silent run-through. The sample upload and report download are removed afterwards.
 */
import "dotenv/config";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { chromium } from "playwright";

const BASE = process.env.DEMO_URL ?? "http://localhost:3000";
const ORG = `${BASE}/o/demo-consumer-goods`;
const OUT = path.resolve("demo");
const SIZE = { width: 1440, height: 900 };
const PASSWORD = "Demo@12345";

// ── In-page layer: window frame, camera, boxes, callouts, cards, cursor ────────────────
const OVERLAY = () => {
  if (window !== window.top) return; // not inside the document preview frame
  const W = 1440;
  const H = 900;
  const REST = { s: 0.9, dy: -12 };
  const EASE = "cubic-bezier(.2,.8,.2,1)";
  const Z = 2147483000;
  const state = { s: REST.s, tx: (W - REST.s * W) / 2, ty: (H - REST.s * H) / 2 + REST.dy };
  const css = `
    html{background:#0b0e12!important;overflow:hidden!important;height:100%!important}
    body{height:100%!important;overflow:hidden!important;margin:0!important;transform-origin:0 0;border-radius:14px;
      box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.07);transition:transform .85s ${EASE},opacity .24s ease}
    [data-slot=sidebar-wrapper]{height:100%!important;min-height:0!important}
    main[data-slot=sidebar-inset]{overflow-y:auto!important;min-height:0!important;height:100%!important}
    body>div.min-h-svh{height:100%!important;min-height:0!important;overflow-y:auto!important}
    nextjs-portal{display:none!important}
    .__d{position:fixed;z-index:${Z};font-family:"Segoe UI",system-ui,sans-serif;pointer-events:none;box-sizing:border-box}
    .__b{position:absolute;z-index:1000;font-family:"Segoe UI",system-ui,sans-serif;pointer-events:none;box-sizing:border-box}
    #__demo_chapter{top:9px;left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:#13171c;color:#e6e9ed;
      font-weight:600;font-size:11px;letter-spacing:.1em;text-transform:uppercase;box-shadow:0 2px 10px rgba(0,0,0,.4);transition:opacity .25s}
    #__demo_chapter:empty{opacity:0}
    #__demo_chapter i{font-style:normal;color:#22c55e;margin-right:8px}
    #__demo_cursor{width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:rgba(17,20,24,.18);border:2px solid #111418;
      transition:transform .12s;z-index:${Z + 5}}
    #__demo_cursor.down{transform:scale(.72);background:rgba(17,20,24,.5)}
    #__demo_cursor{opacity:0;transition:transform .12s,opacity .2s}
    .__box{border:2px solid #16a34a;border-radius:10px;box-shadow:0 0 0 4px rgba(22,163,74,.14),0 8px 24px rgba(0,0,0,.18);opacity:0;
      transform:scale(1.05);transition:opacity .22s ease,transform .32s ${EASE}}
    .__box.on{opacity:1;transform:none}
    .__box.dim{opacity:.3}
    .__box.red{border-color:#dc2626;box-shadow:0 0 0 4px rgba(220,38,38,.14),0 8px 24px rgba(0,0,0,.18)}
    .__callout{display:flex;align-items:center;gap:11px;padding:11px 16px 11px 14px;border-radius:11px;background:#101418;color:#fff;
      font-weight:600;font-size:17px;line-height:1.2;box-shadow:0 12px 32px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.06);white-space:nowrap;
      clip-path:inset(0 100% 0 0 round 11px);transform:translateY(8px);transition:clip-path .32s ${EASE},transform .32s ${EASE},opacity .2s}
    .__callout.on{clip-path:inset(0 0 0 0 round 11px);transform:none}
    .__callout.off{opacity:0}
    .__callout::before{content:"";width:4px;height:18px;border-radius:2px;background:#22c55e;flex:none}
    .__callout.red::before{background:#dc2626}
    .__callout small{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#9aa3ad;font-weight:700;margin-bottom:2px}
    .__chips{display:flex;gap:8px;align-items:center}
    .__chip{padding:9px 14px;border-radius:9px;background:#101418;color:#fff;font-weight:600;font-size:16px;white-space:nowrap;
      box-shadow:0 10px 28px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.06);opacity:0;transform:translateY(8px) scale(.96);transition:opacity .26s,transform .3s ${EASE}}
    .__chip.on{opacity:1;transform:none}
    .__chip b{color:#22c55e;font-weight:700}
    .__arrow{color:#8b95a0;font-size:18px;opacity:0;transition:opacity .2s}
    .__arrow.on{opacity:1}
    .__list{padding:14px 18px 10px;border-radius:12px;background:#101418;color:#fff;box-shadow:0 12px 32px rgba(0,0,0,.4),0 0 0 1px rgba(255,255,255,.06);
      min-width:300px;opacity:0;transform:translateY(8px);transition:opacity .25s,transform .3s ${EASE}}
    .__list.on{opacity:1;transform:none}
    .__list small{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#9aa3ad;font-weight:700;margin-bottom:8px}
    .__list div{display:none;align-items:center;gap:10px;font-size:16px;font-weight:600;padding:6px 0;opacity:0;transform:translateX(-8px) scale(.97);
      transition:opacity .22s,transform .26s ${EASE}}
    .__list div.on{display:flex;animation:__pop .26s ${EASE} both}
    @keyframes __pop{to{opacity:1;transform:none}}
    .__list div::before{content:"✓";display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#16a34a;color:#fff;
      font-size:12px;font-weight:800;flex:none}
    #__demo_card{inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#0b0e12;color:#fff;
      text-align:center;padding:0 90px;transition:opacity .24s ease;z-index:${Z + 3}}
    #__demo_card::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 50% 38%,rgba(255,255,255,.065),transparent 62%)}
    #__demo_card>*{position:relative}
    #__demo_card h1{font-size:58px;margin:0;font-weight:700;letter-spacing:-.025em;line-height:1.12}
    #__demo_card h1.xl{font-size:74px}
    #__demo_card h1 em{font-style:normal;color:#22c55e}
    #__demo_card p{font-size:23px;margin:0;color:#aeb6bf;max-width:900px;line-height:1.45}
    #__demo_card small{font-size:13px;color:#7c8691;letter-spacing:.16em;text-transform:uppercase;font-weight:700}
    #__demo_card .stat{font-size:150px;font-weight:800;letter-spacing:-.05em;line-height:1}
    #__demo_card .mono{font-family:Consolas,ui-monospace,monospace;font-size:19px;color:#8b95a0}
    #__demo_card .mark{display:flex;align-items:center;gap:18px;font-size:64px;font-weight:800;letter-spacing:-.03em}
    #__demo_card .mark i{width:72px;height:72px;border-radius:18px;background:#16a34a;display:grid;place-items:center;font-style:normal;font-size:40px}
    #__demo_card .badges{display:grid;grid-template-columns:repeat(4,228px);gap:14px;margin-top:10px;text-align:left}
    #__demo_card .badge{padding:18px 18px;border-radius:14px;background:rgba(255,255,255,.045);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1);
      font-size:20px;font-weight:600;opacity:0;transform:translateY(10px) scale(.97);transition:opacity .28s,transform .34s ${EASE}}
    #__demo_card .badge.on{opacity:1;transform:none}
    #__demo_card .badge b{display:block;font-size:12px;color:#8b95a0;letter-spacing:.1em;text-transform:uppercase;margin-bottom:6px;font-weight:700}
    .k{opacity:0;transform:translateY(16px);clip-path:inset(0 0 100% 0);animation:__rise .5s ${EASE} both}
    .k.wait{animation-play-state:paused}
    @keyframes __rise{to{opacity:1;transform:none;clip-path:inset(-10% -5% -25% -5%)}}`;

  const root = () => document.documentElement;
  const el = (id) => document.getElementById(id);
  const matrix = () => {
    const t = getComputedStyle(document.body).transform;
    if (!t || t === "none") return { s: 1, tx: 0, ty: 0 };
    const m = new DOMMatrixReadOnly(t);
    return { s: m.a, tx: m.e, ty: m.f };
  };
  const clamp = (v, lo, hi) => (lo > hi ? v : Math.min(hi, Math.max(lo, v)));
  const localRect = (node) => {
    const r = node.getBoundingClientRect();
    const m = matrix();
    return { x: (r.left - m.tx) / m.s, y: (r.top - m.ty) / m.s, w: r.width / m.s, h: r.height / m.s };
  };
  const restFor = (s) => ({ s, tx: (W - s * W) / 2, ty: (H - s * H) / 2 + REST.dy });

  function setCam(s, tx, ty, ms = 850, ease = EASE) {
    const b = document.body;
    b.style.transition = `transform ${ms}ms ${ease}, opacity 240ms ease`;
    b.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${s.toFixed(4)})`;
    Object.assign(state, { s, tx, ty });
  }
  function rest(ms = 850) {
    const r = restFor(REST.s);
    setCam(r.s, r.tx, r.ty, ms);
  }
  /** Zooms so `node` sits in the middle of the frame (the window always covers the viewport). */
  function focus(node, o = {}) {
    const L = localRect(node);
    let s = o.s ?? 1.3;
    if (o.fit) {
      const m = o.margin ?? 90;
      s = Math.max(1, Math.min(o.max ?? 1.6, (W - 2 * m) / L.w, (H - 2 * m) / L.h));
    }
    const cx = L.x + L.w / 2;
    const cy = L.y + L.h / 2;
    const tx = clamp(W / 2 - s * cx + (o.dx ?? 0), W - s * W, 0);
    const ty = clamp(H / 2 - s * cy + (o.dy ?? 0), H - s * H, 0);
    setCam(s, tx, ty, o.ms ?? 850, o.ease ?? EASE);
  }
  /** Scrolls the page so `node` is inside the window before the camera goes to it; true if it had to. */
  function ensureVisible(node) {
    const L = localRect(node);
    if (L.y >= 56 && L.y + L.h <= H - 40 && L.x >= 0 && L.x + L.w <= W) return false;
    node.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
    return true;
  }
  /** A slow push-in that keeps the centre of the frame where it is (Ken Burns). */
  function drift(ms = 6000, ds = 0.035) {
    const c = { x: (W / 2 - state.tx) / state.s, y: (H / 2 - state.ty) / state.s };
    const s = state.s + ds;
    setCam(s, W / 2 - s * c.x, H / 2 - s * c.y, ms, "linear");
  }
  function hidden() {
    const b = document.body;
    const r = restFor(0.86);
    b.style.transition = "none";
    b.style.transform = `translate(${r.tx.toFixed(2)}px, ${(r.ty + 10).toFixed(2)}px) scale(0.86)`;
    b.style.opacity = "0";
    Object.assign(state, r);
  }
  function leave(ms = 220) {
    clear();
    cursor(false);
    const b = document.body;
    const s = state.s * 0.95;
    const c = { x: (W / 2 - state.tx) / state.s, y: (H / 2 - state.ty) / state.s };
    b.style.transition = `transform ${ms}ms ease-in, opacity ${ms}ms ease-in`;
    b.style.transform = `translate(${(W / 2 - s * c.x).toFixed(2)}px, ${(H / 2 - s * c.y).toFixed(2)}px) scale(${s.toFixed(4)})`;
    b.style.opacity = "0";
    sessionStorage.setItem("__demo_enter", "1");
  }
  function enter(ms = 280) {
    const b = document.body;
    void b.getBoundingClientRect(); // commit the hidden state before animating from it
    b.style.transition = `transform ${ms}ms ${EASE}, opacity ${Math.round(ms * 0.8)}ms ease-out`;
    b.style.opacity = "1";
    rest(ms);
    sessionStorage.removeItem("__demo_enter");
  }
  function scroll(y, smooth = true) {
    const m = document.querySelector("main[data-slot=sidebar-inset]") ?? document.querySelector("body>div.min-h-svh") ?? document.scrollingElement;
    m.scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" });
  }

  function box(node, o = {}) {
    const L = localRect(node);
    const pad = o.pad ?? 6;
    if (o.replace) for (const b of document.querySelectorAll(".__box")) b.classList.add("dim");
    const d = document.createElement("div");
    d.className = `__b __box${o.red ? " red" : ""}`;
    Object.assign(d.style, { left: `${L.x - pad}px`, top: `${L.y - pad}px`, width: `${L.w + 2 * pad}px`, height: `${L.h + 2 * pad}px` });
    document.body.appendChild(d);
    setTimeout(() => d.classList.add("on"), o.delay ?? 0);
  }
  function clearBoxes() {
    for (const b of document.querySelectorAll(".__box")) {
      b.classList.remove("on");
      setTimeout(() => b.remove(), 300);
    }
  }
  /** Anchored overlays go inside <body> (page coordinates), free ones on the viewport. */
  function mount(d, o) {
    if (o.at) {
      d.className = d.className.replace("__d", "__b");
      document.body.appendChild(d);
    } else root().appendChild(d);
  }
  function placeNear(d, o) {
    if (!o.at) {
      Object.assign(d.style, { right: `${o.right ?? 96}px`, top: `${o.top ?? 92}px` });
      return;
    }
    const R = localRect(o.at);
    const w = d.offsetWidth;
    const h = d.offsetHeight;
    let left = o.align === "right" ? R.x + R.w - w : R.x;
    left = clamp(left, 12, W - w - 12);
    const top = o.side === "below" ? R.y + R.h + 12 : R.y - h - 12;
    Object.assign(d.style, { left: `${left}px`, top: `${clamp(top, 8, H - h - 8)}px` });
  }
  function callout(html, o = {}) {
    if (!o.keep) clearCallouts();
    const d = document.createElement("div");
    d.className = `__d __callout${o.red ? " red" : ""}`;
    d.innerHTML = html;
    mount(d, o);
    placeNear(d, o);
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add("on")));
  }
  function clearCallouts() {
    for (const c of document.querySelectorAll(".__callout,.__chips,.__list")) {
      c.classList.add("off");
      c.style.opacity = "0";
      setTimeout(() => c.remove(), 260);
    }
  }
  function chips(items, o = {}) {
    clearCallouts();
    const d = document.createElement("div");
    d.className = "__d __chips";
    d.innerHTML = items.map((t, i) => `${i ? '<span class="__arrow">→</span>' : ""}<span class="__chip">${t}</span>`).join("");
    mount(d, o);
    placeNear(d, o);
    const parts = [...d.children];
    parts.forEach((p, i) => setTimeout(() => p.classList.add("on"), 40 + Math.floor(i / 2) * (o.stagger ?? 420) + (p.classList.contains("__arrow") ? -160 : 0)));
  }
  function checklist(title, items, o = {}) {
    clearCallouts();
    const d = document.createElement("div");
    d.className = "__d __list";
    d.id = "__demo_list";
    d.innerHTML = `<small>${title}</small>${items.map((t) => `<div>${t}</div>`).join("")}`;
    mount(d, o);
    placeNear(d, o);
    requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add("on")));
  }
  function check(i) {
    el("__demo_list")?.querySelectorAll("div")[i]?.classList.add("on");
  }
  function clear() {
    clearBoxes();
    clearCallouts();
  }

  function card(html) {
    const old = el("__demo_card");
    if (old) {
      old.id = "";
      old.style.opacity = "0";
      setTimeout(() => old.remove(), 260);
    }
    const c = document.createElement("div");
    c.id = "__demo_card";
    c.className = "__d";
    c.innerHTML = html;
    let i = 0;
    for (const k of c.querySelectorAll(".k:not(.wait)")) k.style.animationDelay = `${i++ * 110}ms`;
    root().appendChild(c);
    el("__demo_cursor")?.style.setProperty("display", "none");
  }
  function reveal(selector) {
    for (const k of document.querySelectorAll(selector)) {
      k.style.animationDelay = "0ms";
      k.classList.remove("wait");
      k.classList.add("on");
    }
  }
  function hideCard() {
    const c = el("__demo_card");
    if (!c) return;
    c.style.opacity = "0";
    setTimeout(() => c.remove(), 260);
    el("__demo_cursor")?.style.removeProperty("display");
  }
  function cursor(show) {
    el("__demo_cursor")?.style.setProperty("opacity", show ? "1" : "0");
  }
  function chapter(html) {
    sessionStorage.setItem("__demo_chapter", html);
    const c = el("__demo_chapter");
    if (c) c.innerHTML = html;
  }

  function install() {
    if (el("__demo_chapter")) return;
    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);
    const chip = document.createElement("div");
    chip.id = "__demo_chapter";
    chip.className = "__d";
    chip.innerHTML = sessionStorage.getItem("__demo_chapter") ?? "";
    root().appendChild(chip);
    const cur = document.createElement("div");
    cur.id = "__demo_cursor";
    cur.className = "__d";
    const pos = sessionStorage.getItem("__demo_cursor")?.split(",");
    if (pos) Object.assign(cur.style, { left: `${pos[0]}px`, top: `${pos[1]}px` });
    root().appendChild(cur);
    addEventListener("mousemove", (e) => {
      cur.style.left = `${e.clientX}px`;
      cur.style.top = `${e.clientY}px`;
      sessionStorage.setItem("__demo_cursor", `${e.clientX},${e.clientY}`);
    });
    addEventListener("mousedown", () => cur.classList.add("down"));
    addEventListener("mouseup", () => cur.classList.remove("down"));
    if (sessionStorage.getItem("__demo_enter") === "1") hidden();
    else rest(0);
  }
  window.__demo = { focus, rest, drift, hidden, leave, enter, scroll, ensureVisible, box, clearBoxes, callout, clearCallouts, chips, checklist, check, clear, card, reveal, hideCard, chapter, cursor };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install);
  else install();
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

// ── Timeline: loading gaps are cut; scenes, cues and sound effects live on the final (cut) timeline
let recordingStart = 0;
const cuts = [];
let cutTotal = 0;
const now = () => (Date.now() - recordingStart) / 1000; // raw recording seconds
const finalTime = () => now() - cutTotal; // seconds on the final timeline
async function cutWhile(fn) {
  const from = now() + 0.04;
  await fn();
  const to = now() - 0.04;
  if (to > from) {
    cuts.push([from, to]);
    cutTotal += to - from;
  }
}

let narration = { durations: {}, scenes: {} };
const scenes = [];
const events = [];
let current = null;
let cueIndex = 0;

/** Starts a narrated scene: its narration is laid down from this point of the final timeline. */
async function scene(page, name, number, label) {
  current = { name, start: Math.max(0, finalTime()) };
  cueIndex = 0;
  scenes.push(current);
  await page.evaluate((h) => window.__demo.chapter(h), label ? `<i>${number}</i>${label}` : "");
}
const spoken = () => narration.scenes[current.name] ?? { duration: narration.durations[current.name] ?? 0, tail: 0, words: [] };

/** Waits until the narrator reaches `word` (searched forward from the last cue), `lead` seconds early. */
async function at(word, lead = 0.1) {
  const words = spoken().words;
  const target = norm(word);
  for (let i = cueIndex; i < words.length; i++) {
    if (norm(words[i].w).startsWith(target)) {
      cueIndex = i + 1;
      const ms = (current.start + words[i].s - lead - finalTime()) * 1000;
      if (ms > 0) await wait(ms);
      return;
    }
  }
  if (words.length) console.warn(`  cue "${word}" not found in ${current.name}`);
}
/** Holds until the scene's narration (and its tail) has ended, `offset` seconds later (negative: earlier). */
async function holdUntilEnd(offset = 0.2) {
  const n = spoken();
  const ms = (current.start + n.duration + (n.tail ?? 0) + offset - finalTime()) * 1000;
  if (ms > 0) await wait(ms);
}
const sfx = (name) => events.push({ t: Math.round(finalTime() * 1000) / 1000, sfx: name });

// ── Page helpers ──────────────────────────────────────────────────────────────────────
const call = (page, fn, arg) => page.evaluate(([f, a]) => window.__demo[f](a), [fn, arg]);
async function focus(locator, o = {}) {
  const scrolled = await locator.first().evaluate((node) => window.__demo.ensureVisible(node));
  if (scrolled) await wait(520);
  await locator.first().evaluate((node, o) => window.__demo.focus(node, o), o);
  sfx("zoom");
}
async function box(locator, o = {}) {
  await locator.first().evaluate((node, o) => window.__demo.box(node, o), o);
  if (!o.silent) sfx(o.red ? "alert" : "tick");
}
const calloutAt = (locator, html, o = {}) => locator.first().evaluate((node, [h, o]) => window.__demo.callout(h, { ...o, at: node }), [html, o]);
const chipsAt = (locator, items, o = {}) => locator.first().evaluate((node, [items, o]) => window.__demo.chips(items, { ...o, at: node }), [items, o]);
async function leave(page) {
  sfx("whoosh");
  await page.evaluate(() => window.__demo.leave());
  await wait(240);
}
const enter = (page) => page.evaluate(() => window.__demo.enter());
async function restCam(page, ms = 600) {
  await page.evaluate((ms) => window.__demo.rest(ms), ms);
  await wait(ms + 40);
}

async function settle(page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
  await page.locator('[aria-label="Loading"]').waitFor({ state: "detached", timeout: 20_000 }).catch(() => {});
}

async function moveTo(page, locator, steps = 14) {
  const box = await locator.first().boundingBox();
  await page.evaluate(() => window.__demo.cursor(true));
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps });
  await wait(120);
}

/** Waits for content that only exists once the page has fully streamed in. */
async function ready(page, text) {
  if (text) await page.getByText(text, { exact: typeof text === "string" }).first().waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Loading"]'), null, { timeout: 60_000, polling: 200 });
  await settle(page);
  await wait(150);
}

/** Leaves the current page, opens `url` (the wait is cut out) and brings the new page in. */
async function go(page, url, readyText) {
  await restCam(page, 300);
  await holdUntilEnd(-0.2);
  await leave(page);
  await cutWhile(async () => {
    await page.goto(url);
    await ready(page, readyText);
  });
  await enter(page);
}

/** Clicks a sidebar link and brings the destination page in once it has streamed (the click and the wait are cut out).
 *  `hold` is how long before the narration ends the page leaves; null leaves at once (mid-sentence). */
async function nav(page, name, readyText, { hold = -0.05 } = {}) {
  await restCam(page, 300);
  const link = page.getByRole("link", { name, exact: true }).first();
  await moveTo(page, link, 8);
  if (hold !== null) await holdUntilEnd(hold);
  await leave(page);
  await cutWhile(async () => {
    await link.click();
    await ready(page, readyText);
  });
  await enter(page);
}

/** Logs in off-camera and returns the session cookies. */
async function sessionCookies(browser, email) {
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`);
  await p.getByLabel("Work email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await p.getByRole("button", { name: "Log in" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
  const cookies = await ctx.cookies();
  await ctx.close();
  return cookies;
}

async function switchSession(context, cookies) {
  await context.clearCookies();
  await context.addCookies(cookies);
}

async function warmUp(cookies, routes) {
  const header = { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") };
  for (const r of routes) await fetch(r, { headers: header }).catch(() => {});
}

const SAMPLE_FILE = "greenloop-certificate-000519.png";

/** Removes everything the recording created: the sample upload, downloaded-report records and their audit entries. */
async function cleanup(since) {
  const client = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await client.connect();
  const files = `SELECT id FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`;
  await client.query(`DELETE FROM "Extraction" WHERE "fileId" IN (${files})`);
  await client.query(`DELETE FROM "StoredFileContent" WHERE "fileId" IN (${files})`);
  await client.query(`DELETE FROM "StoredFile" WHERE "fileName" = '${SAMPLE_FILE}'`);
  if (since) {
    const org = `SELECT id FROM "Organization" WHERE slug = 'demo-consumer-goods'`;
    await client.query(`DELETE FROM "Report" WHERE "createdAt" >= $1 AND "organizationId" IN (${org})`, [since]);
    await client.query(`DELETE FROM "AuditLog" WHERE "createdAt" >= $1 AND "organizationId" IN (${org})`, [since]);
  }
  await client.query(`DELETE FROM "RateLimit" WHERE key LIKE 'login:%' OR key LIKE 'extract%' OR key LIKE 'report%'`);
  await client.end();
}

/** A sample certificate image matching what the fake AI provider returns (an image, because headless Chromium cannot preview PDFs). */
async function sampleCertificate(browser, file) {
  const rows = [
    ["Certificate number", "EPR/KA-0177/2026/000519"],
    ["Processor registration", "PWP-KA-0177"],
    ["Category of plastic packaging", "Category II"],
    ["Type", "Recycling"],
    ["Quantity", '<s>18,000 kg</s> <span class="hand">18,500</span>'],
    ["Date of issue", "02-10-2026"],
    ["Date of transfer", "&nbsp;"],
    ["Financial year", "2026-27"],
    ["Transferred to", "Demo Consumer Goods Pvt Ltd"],
  ];
  const html = `<html><body style="margin:0;font-family:Georgia,serif;background:#fff">
    <div style="margin:28px;border:3px double #0f5a33;padding:44px 52px;height:1060px;box-sizing:border-box;position:relative">
      <div style="font:700 34px Georgia;color:#0f5a33">GreenLoop Plastics LLP</div>
      <div style="color:#555;font-size:17px;margin-top:6px">Registered Plastic Waste Processor · Bengaluru, Karnataka</div>
      <div style="font:700 26px Georgia;margin:56px 0 28px;letter-spacing:.04em">EPR CERTIFICATE — RECYCLING</div>
      <table style="width:100%;border-collapse:collapse;font-size:19px">${rows
        .map(([k, v]) => `<tr><td style="color:#555;padding:13px 0;border-bottom:1px solid #dde5df;width:46%">${k}</td><td style="font-weight:700;border-bottom:1px solid #dde5df">${v}</td></tr>`)
        .join("")}</table>
      <div style="position:absolute;bottom:150px;left:52px;border-top:1px solid #555;width:240px;padding-top:8px;color:#555">Authorised signatory</div>
      <div style="position:absolute;bottom:40px;left:52px;color:#b33;font:700 13px Arial">SAMPLE DOCUMENT — FOR PRODUCT DEMONSTRATION ONLY</div>
    </div>
    <style>.hand{font:700 22px "Segoe Print","Comic Sans MS",cursive;color:#1d3fa8;display:inline-block;transform:rotate(-4deg)}</style>
  </body></html>`;
  const page = await browser.newPage({ viewport: { width: 850, height: 1116 } });
  await page.setContent(html);
  await page.screenshot({ path: file });
  await page.close();
}

const cardOf = (page, text) => page.locator("[data-slot=card]").filter({ hasText: text }).first();
const statOf = (page, label) => page.getByText(label, { exact: true }).first().locator("xpath=..");

async function main() {
  setTimeout(() => {
    console.error("Recording timed out");
    process.exit(1);
  }, 10 * 60_000).unref();
  narration = await readFile(path.join(OUT, "narration.json"), "utf8")
    .then((s) => JSON.parse(s))
    .catch(() => ({ durations: {}, scenes: {} }));
  const narrated = Object.keys(narration.durations).length > 0;
  const videoFile = path.join(OUT, "eprflow-demo.webm");
  await rm(videoFile, { force: true });
  await rm(path.join(OUT, "timeline.json"), { force: true });
  await mkdir(OUT, { recursive: true });
  const samplePath = path.join(OUT, SAMPLE_FILE);
  await cleanup();

  const browser = await chromium.launch();
  await sampleCertificate(browser, samplePath);
  console.log(`Creating sessions… (${narrated ? "narrated" : "no narration"})`);
  const admin = await sessionCookies(browser, "admin@demo.eprflow.in");
  const consultant = await sessionCookies(browser, "consultant@demo.eprflow.in");
  await warmUp(admin, ["/dashboard", "/targets", "/extractions", "/certificates", "/impact", "/reports", "/calendar", "/audit-log"].map((r) => ORG + r));
  await warmUp(consultant, [`${BASE}/consultant`]);
  const since = new Date();

  const context = await browser.newContext({ viewport: SIZE, colorScheme: "light", recordVideo: { dir: OUT, size: SIZE }, acceptDownloads: true });
  await context.addInitScript(OVERLAY);
  await switchSession(context, admin);
  const page = await context.newPage();
  recordingStart = Date.now(); // the video timeline starts with the page
  page.on("dialog", (d) => d.accept());
  const log = (s) => console.log(`${s.padEnd(22)} ${finalTime().toFixed(1)}s`);

  try {
    // ── 1. The hook ───────────────────────────────────────────────────────
    await page.goto(`${ORG}/dashboard`);
    await ready(page, "Compliance score");
    await page.evaluate(() => window.__demo.hidden());
    await call(page, "card", `<small class="k">Rethinking waste · India's EPR</small><h1 class="k">Producers must pay to recycle<br/>what they sell — and prove it</h1><p class="k">The proof is a certificate from a recycler.</p>`);
    cuts.push([0, now()]); // everything before the first card is loading
    cutTotal = now();
    await scene(page, "hook", "", "");
    log("1. The problem");
    await at("In 2024", 0.15);
    await call(page, "card", `<small class="k">CPCB audits, 2024</small><div class="stat k wait" data-r="stat">6 lakh</div><h1 class="k wait" data-r="stat">fake certificates at four recyclers</h1><p class="k">One unit that was not even operating had "recycled" 3.48 lakh tonnes on paper.</p>`);
    await at("six", 0.12);
    sfx("tick");
    await call(page, "reveal", "[data-r=stat]");
    await at("Recycling", 0.15);
    await call(page, "card", `<small class="k">The problem</small><h1 class="xl k">Recycling you can't verify</h1><h1 class="xl k wait" data-r="story">is just a <em>story</em></h1>`);
    await at("is", 0.1);
    await call(page, "reveal", "[data-r=story]");
    await holdUntilEnd(-0.05);

    // ── 2. The name ───────────────────────────────────────────────────────
    await scene(page, "name", "", "");
    sfx("whoosh");
    await call(page, "card", `<div class="mark k"><i>♻</i>EPRFlow</div><p class="k wait" data-r="tag">Producer responsibility, in tonnes you can prove.</p>`);
    await at("turns", 0.05);
    await call(page, "reveal", "[data-r=tag]");
    await holdUntilEnd(-0.25);

    // ── 3. Dashboard ──────────────────────────────────────────────────────
    log("2. Dashboard");
    sfx("whoosh");
    await enter(page);
    await call(page, "hideCard");
    await scene(page, "dashboard", "01", "Dashboard");
    const score = cardOf(page, "Compliance score");
    const remaining = cardOf(page, "Obligation remaining");
    const ec = cardOf(page, "EC risk if unmet");
    await at("fulfilled", 0.6);
    await focus(score, { s: 1.5, ms: 900 });
    await box(score, { delay: 380 });
    await at("remains", 0.3);
    await focus(remaining, { s: 1.5, ms: 800 });
    await box(remaining, { delay: 330, replace: true });
    await at("penalty", 0.3);
    await focus(ec, { s: 1.5, ms: 800 });
    await box(ec, { delay: 330, replace: true });
    const strip = page.getByRole("link", { name: /Waste impact · FY/ }).first();
    await at("strip", 0.4);
    await call(page, "clearBoxes");
    await focus(strip, { fit: true, max: 1.45, ms: 900 });
    await at("went", 0.15);
    await box(statOf(page, "Placed on market"), { replace: true });
    await at("verifiably", 0.15);
    await box(statOf(page, "Verifiably recycled"), { replace: true });
    await at("held", 0.15);
    await box(statOf(page, "Held back by checks"), { replace: true });
    await holdUntilEnd(-0.9);

    // ── 4. Targets ────────────────────────────────────────────────────────
    log("3. Targets");
    await nav(page, "Targets", "Obligation details");
    await scene(page, "targets", "02", "Targets");
    const obligation = cardOf(page, "Obligation details");
    await at("computed", 0.4);
    await focus(obligation, { fit: true, max: 1.25, margin: 70, ms: 900 });
    await at("sales", 0.2);
    await chipsAt(obligation, ["Sales data", "Rule in force", "<b>Target</b>"], { stagger: 520 });
    await at("version", 0.5);
    await call(page, "clearCallouts");
    const rules = cardOf(page, "Rules applied");
    await focus(rules, { fit: true, max: 1.3, margin: 70, ms: 900 });
    await box(rules.getByRole("columnheader", { name: "Version" }), { delay: 420, pad: 10 });
    await at("number", 0.1);
    await calloutAt(rules, `<span><small>Versioned regulation</small>Rule version behind every number</span>`, { side: "above" });
    await holdUntilEnd(-0.9);

    // ── 5. AI extraction ──────────────────────────────────────────────────
    log("4. AI extraction");
    await nav(page, "AI extraction", "Read with AI");
    await scene(page, "extraction", "03", "AI document reading");
    const type = page.getByText("EPR certificate", { exact: true });
    await moveTo(page, type);
    await type.click();
    await moveTo(page, page.locator("label[for=extract-file]").first()).catch(() => {});
    await page.locator("#extract-file").setInputFiles(samplePath);
    sfx("tick");
    const read = page.getByRole("button", { name: "Read with AI" });
    await at("AI", 0.6);
    await moveTo(page, read);
    await leave(page);
    await cutWhile(async () => {
      await read.click();
      await page.waitForURL(/\/extractions\/[a-z0-9]{10,}$/, { timeout: 90_000 });
      await ready(page, "Check before saving");
      // The stand-in provider's name is a development detail; show just the document type.
      await page.evaluate(() => {
        const els = [...document.querySelectorAll("main p, main div, main span")].filter((e) => /read by fake-extractor/.test(e.textContent ?? ""));
        const el = els.sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0];
        if (el) el.textContent = (el.textContent ?? "").replace(/\s*·\s*read by[\s\S]*$/, "");
      });
    });
    await enter(page);
    const checks = page.getByText("Check before saving").first().locator("xpath=..");
    await at("schema", 0.3);
    await focus(page.locator("main").first(), { s: 1.08, ms: 900, dy: 40 });
    await page.evaluate(() => window.__demo.cursor(false));
    await at("low-confidence", 0.5);
    await focus(checks, { fit: true, max: 1.4, margin: 110, ms: 850 });
    await box(page.getByText(/Low confidence/).first(), { delay: 380, pad: 4 });
    await at("first", 0.1);
    await box(page.getByLabel(/^Quantity/).first(), { replace: true, pad: 5 }).catch(() => {});
    const submit = page.getByRole("button", { name: "Submit for approval" });
    await at("Nothing", 0.3);
    await call(page, "clearBoxes");
    await focus(submit, { s: 1.3, ms: 850, dy: -80 });
    await calloutAt(submit, `<span><small>Nothing saved automatically</small>Human-in-the-loop approval</span>`, { side: "above", align: "right" });
    await at("approves", 0);
    sfx("ping");
    await holdUntilEnd(-0.9);

    // ── 6. Fraud checks ───────────────────────────────────────────────────
    log("5. Fraud checks");
    await nav(page, "Certificates", "EPR certificates");
    await scene(page, "fraud", "04", "Fraud checks");
    const CHECKS = ["Number claimed by another company", "Recycler over registered capacity", "Recycler suspended or unverified", "Identical document files", "Impossible dates"];
    await at("checked", 0.2);
    await page.evaluate((items) => window.__demo.checklist("5 automated fraud checks", items, { right: 100, top: 196 }), CHECKS);
    await at("claimed", 0.05);
    sfx("tick");
    await call(page, "check", 0);
    await at("capacity", 0.05);
    sfx("tick");
    await call(page, "check", 1);
    await at("suspended", 0.05);
    sfx("tick");
    await call(page, "check", 2);
    await at("identical", 0.05);
    sfx("tick");
    await call(page, "check", 3);
    await at("impossible", 0.05);
    sfx("tick");
    await call(page, "check", 4);
    const flagged = page.getByRole("link", { name: "EPR/MH-0412/2026/000777" }).first();
    await at("dates", 0.5);
    await call(page, "clearCallouts");
    await moveTo(page, flagged, 10);
    await leave(page);
    await cutWhile(async () => {
      await flagged.click();
      await ready(page, /already been claimed elsewhere on EPRFlow/);
    });
    await enter(page);
    const fraudCard = cardOf(page, "Fraud checks");
    await at("double-sold", 0.35);
    await focus(fraudCard, { fit: true, max: 1.35, margin: 100, ms: 850 });
    await box(page.getByText(/already been claimed elsewhere on EPRFlow/).first(), { delay: 350, red: true, pad: 8, silent: true });
    await at("blocked", 0.05);
    await box(page.getByText(/Approval is blocked/).first(), { red: true, pad: 8, replace: true });
    await calloutAt(page.getByText(/Approval is blocked/), `<span><small>Double-sold certificate</small>Approval blocked — it cannot count</span>`, { side: "below", red: true });
    await holdUntilEnd(-0.9);

    // ── 7. Waste impact ───────────────────────────────────────────────────
    log("6. Waste impact");
    await nav(page, "Waste impact", "Where this year's recycling claims stand");
    await scene(page, "impact", "05", "Waste impact");
    await call(page, "drift", 3200);
    const tiles = statOf(page, "Verifiably recycled").locator("xpath=..").locator("xpath=..");
    await at("Placed", 0.55);
    await focus(tiles, { fit: true, max: 1.3, margin: 60, ms: 900 });
    await box(cardOf(page, "Placed on market"), { delay: 380, replace: true });
    await at("Verifiably", 0.1);
    await box(cardOf(page, "Verifiably recycled"), { replace: true });
    await at("Held", 0.1);
    await box(cardOf(page, "Held back by checks"), { replace: true });
    await at("unproven", 0.1);
    await box(cardOf(page, "Still unproven"), { replace: true });
    const claims = cardOf(page, "Where this year's recycling claims stand");
    await at("Without", 0.4);
    await call(page, "clearBoxes");
    await focus(claims, { fit: true, max: 1.3, margin: 80, ms: 900 });
    await at("held-back", 0.1);
    await box(claims.getByText(/Held back by checks/).first(), { red: true, pad: 6 });
    await at("regulator", 0.1);
    await calloutAt(claims, `<span><small>Never counted</small>Held-back tonnes stay out of the return</span>`, { side: "below", align: "right", red: true });
    await holdUntilEnd(-0.9);

    // ── 8. Reports ────────────────────────────────────────────────────────
    log("7. Reports");
    await nav(page, "Reports", "CPCB annual return");
    await scene(page, "reports", "06", "CPCB return");
    const annual = cardOf(page, "CPCB annual return");
    const xlsx = annual.getByRole("button", { name: /^XLSX/ }).first();
    await at("CPCB", 0.3);
    await focus(annual, { fit: true, max: 1.35, margin: 120, ms: 900 });
    await at("one", 0.35);
    await moveTo(page, xlsx, 10);
    const download = page.waitForEvent("download", { timeout: 60_000 }).catch(() => null);
    await xlsx.click();
    sfx("tick");
    await calloutAt(annual, `<span><small>Straight from verified data</small>1-click CPCB annual return</span>`, { side: "above" });
    await cutWhile(async () => {
      await download;
      await page.getByText(/^Downloaded /).first().waitFor({ timeout: 30_000 }).catch(() => {});
    });
    await holdUntilEnd(-0.9);

    // ── 9. Calendar and audit log ─────────────────────────────────────────
    log("8. Calendar + audit");
    await nav(page, "Calendar", "Compliance calendar");
    await scene(page, "calendar", "07", "Deadlines & audit");
    await call(page, "drift", 2500);
    await at("every", 0.55);
    await nav(page, "Audit log", "Every change in this organization, who made it and when.", { hold: null });
    await call(page, "drift", 2500);
    await holdUntilEnd(-0.9);

    // ── 10. Consultants ───────────────────────────────────────────────────
    log("9. Consultants");
    await switchSession(context, consultant);
    await page.evaluate(() => window.__demo.chapter(""));
    await go(page, `${BASE}/consultant`, "All clients");
    await scene(page, "consultant", "08", "Consultant view");
    const clients = page.getByRole("link", { name: /GreenPack/ }).first();
    await at("riskiest", 0.3);
    await focus(clients, { s: 1.25, ms: 900 }).catch(() => {});
    await box(clients, { delay: 380 }).catch(() => {});
    await holdUntilEnd(-0.1);

    // ── 11. The stack ─────────────────────────────────────────────────────
    log("10. Stack + close");
    sfx("whoosh");
    await page.evaluate(() => window.__demo.chapter(""));
    await scene(page, "stack", "", "");
    await call(
      page,
      "card",
      `<small class="k">The stack</small><h1 class="k">Built to ship</h1>
       <div class="badges">
         <div class="badge" data-b="next"><b>Framework</b>Next.js 16</div>
         <div class="badge" data-b="ts"><b>Language</b>TypeScript</div>
         <div class="badge" data-b="pg"><b>Database</b>Postgres on Neon</div>
         <div class="badge" data-b="prisma"><b>Data access</b>Prisma 7 · Zod</div>
         <div class="badge" data-b="domain"><b>Core</b>Pure domain layer · 170+ tests</div>
         <div class="badge" data-b="gemini"><b>Reads documents</b>Gemini</div>
         <div class="badge" data-b="claude"><b>Reads documents</b>Claude</div>
         <div class="badge" data-b="vercel"><b>Deploy</b>Vercel · Cron · Blob</div>
       </div>`,
    );
    for (const [word, key] of [["Next.js", "next"], ["TypeScript", "ts"], ["Postgres", "pg"], ["Prisma", "prisma"], ["domain", "domain"], ["Gemini", "gemini"], ["Claude", "claude"], ["Vercel", "vercel"]]) {
      await at(word, 0.08);
      sfx("tick");
      await call(page, "reveal", `[data-b=${key}]`);
    }
    await holdUntilEnd(-0.1);

    // ── 12. Close ─────────────────────────────────────────────────────────
    await scene(page, "close", "", "");
    sfx("whoosh");
    await call(page, "card", `<div class="mark k"><i>♻</i>EPRFlow</div><h1 class="xl k wait" data-r="tag">Recycling you can prove</h1><p class="mono k wait" data-r="url">github.com/sanjaysaini383/EPR-Flow</p>`);
    await at("Recycling", 0.08);
    await call(page, "reveal", "[data-r=tag]");
    await at("prove", 0);
    await call(page, "reveal", "[data-r=url]");
    await holdUntilEnd(2.2);
    cuts.push([now(), 9999]); // nothing after the closing card
  } finally {
    const end = finalTime();
    const video = page.video();
    await context.close();
    await browser.close();
    if (video) await rename(await video.path(), videoFile);
    await writeFile(
      path.join(OUT, "timeline.json"),
      JSON.stringify({ cuts, scenes: scenes.map((s) => ({ name: s.name, start: Math.round(s.start * 100) / 100 })), events, end: Math.round(end * 100) / 100 }, null, 2),
    );
    await cleanup(since);
  }
  console.log(`Saved ${videoFile} — ${finalTime().toFixed(1)}s after cutting ${cuts.length} loading gaps, ${events.length} sound cues → demo/timeline.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
