/**
 * Generates the demo film's narration with Microsoft Edge's neural voices (free, no key):
 *
 *   node scripts/narrate-demo.mjs            → demo/narration/<scene>.wav + demo/narration.json
 *
 * Every sentence is synthesised on its own with word timestamps, trimmed of its leading and
 * trailing silence, and joined to the rest of its scene with a fixed GAP (a longer `beat` after
 * a punchline). That is what removes the dead air a single long request would leave between
 * sentences. narration.json carries each scene's length, tail and word times: record-demo.mjs
 * waits for those words before it zooms or highlights, and render-demo.mjs builds the captions
 * from them. DEMO_VOICE picks the voice (default en-IN-NeerjaNeural; try en-US-AvaNeural,
 * en-GB-SoniaNeural, en-IN-PrabhatNeural). Needs ffmpeg and ffprobe on PATH.
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const OUT = path.resolve("demo/narration");
const PARTS = path.join(OUT, "parts");
const VOICE = process.env.DEMO_VOICE ?? "en-IN-NeerjaNeural";
const RATE = process.env.DEMO_RATE ?? "+10%";
const GAP = 0.18; // seconds of air between sentences
const BEAT = 0.5; // after a punchline
const LEAD = 0.04; // silence kept before the first word of a sentence
const TAIL = 0.04; // and after the last

/**
 * Scene names must match record-demo.mjs. A line is a sentence (one request each); `beat` adds
 * a pause after it; a scene's `tail` is air held before the next scene starts.
 */
export const NARRATION = {
  hook: {
    lines: [
      "In India, producers must pay to recycle what they sell, and prove it with recycler certificates.",
      "In 2024, CPCB found six lakh fake certificates at just four recyclers.",
      "Recycling you can't verify is just a story.",
    ],
    tail: BEAT,
  },
  name: { lines: ["EPRFlow turns producer responsibility into tonnes you can prove."] },
  dashboard: {
    lines: [
      "The dashboard shows how much of this year's obligation is fulfilled, what remains, and the penalty if it isn't.",
      "And the strip that matters most: what went out, what verifiably came back, and what the checks held back.",
    ],
  },
  targets: {
    lines: [
      "Targets are computed, not typed: from the company's own sales data and the rule in force.",
      "The rule version sits behind every number, so a new CPCB notification is a data update, not a software release.",
    ],
  },
  extraction: {
    lines: [
      "Certificates and invoices arrive as PDFs and photos.",
      "The AI reads them into a strict schema; the reviewer checks every value next to the document, low-confidence fields first.",
      "Nothing is saved until a person approves.",
    ],
  },
  fraud: {
    lines: [
      "Every certificate is checked before it can count: numbers claimed by another company, recyclers over capacity or suspended, identical files, impossible dates.",
      "This one was double-sold, so approval is blocked.",
    ],
    tail: BEAT,
  },
  impact: {
    lines: [
      "This is the page the product exists for.",
      "Placed on market.",
      "Verifiably recycled.",
      "Held back by the checks.",
      "And still unproven against the target.",
      "Without the checks, those held-back tonnes would reach the regulator as recycling that never happened.",
    ],
  },
  reports: { lines: ["When the year closes, the CPCB annual return is one click, from verified data."] },
  calendar: { lines: ["Deadlines come with reminders, and every change is logged."] },
  consultant: { lines: ["Consultants see every client, riskiest first."] },
  stack: {
    lines: [
      "Next.js and TypeScript.",
      "Postgres on Neon, through Prisma.",
      "A pure, unit-tested domain layer.",
      "Gemini or Claude read documents; people approve.",
      "Deployed on Vercel.",
    ],
  },
  close: { lines: ["EPRFlow.", "Recycling you can prove."], tail: 0.3 },
};

const run = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" });
const probeDuration = (file) => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).stdout.trim());
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Speaks one sentence; returns the MP3 and the word boundaries the service reports (seconds). */
async function speak(tts, text) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { audioStream, metadataStream } = tts.toStream(text, { rate: RATE, pitch: "+0Hz" });
      const meta = [];
      metadataStream?.on("data", (chunk) => meta.push(...JSON.parse(chunk.toString()).Metadata));
      const chunks = [];
      for await (const chunk of audioStream) chunks.push(chunk);
      await new Promise((r) => setTimeout(r, 30)); // the last metadata message may trail the audio
      const words = meta
        .filter((m) => m.Type === "WordBoundary")
        .map((m) => ({ text: m.Data.text.Text, start: m.Data.Offset / 1e7, end: (m.Data.Offset + m.Data.Duration) / 1e7 }));
      return { mp3: Buffer.concat(chunks), words };
    } catch (error) {
      if (attempt >= 3) throw error;
      console.warn(`  retrying (${error.message})`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

/** Gives every whitespace token of the sentence a time span from the reported word boundaries. */
function alignWords(text, bounds) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const out = [];
  let bi = 0;
  for (let ti = 0; ti < tokens.length; ti++) {
    let token = tokens[ti];
    let tokenNorm = norm(token);
    if (bi >= bounds.length) {
      const last = out[out.length - 1] ?? { e: 0 };
      out.push({ w: token, s: last.e, e: last.e });
      continue;
    }
    let acc = norm(bounds[bi].text);
    const s = bounds[bi].start;
    let e = bounds[bi].end;
    bi++;
    // One boundary can cover several tokens ("In 2024"), one token several boundaries ("6,00,000").
    while (acc.length > tokenNorm.length && ti + 1 < tokens.length && acc.startsWith(tokenNorm)) {
      ti++;
      token += ` ${tokens[ti]}`;
      tokenNorm += norm(tokens[ti]);
    }
    while (acc.length < tokenNorm.length && bi < bounds.length && tokenNorm.startsWith(acc)) {
      acc += norm(bounds[bi].text);
      e = bounds[bi].end;
      bi++;
    }
    out.push({ w: token, s, e });
  }
  return out;
}

/** Where speech starts and ends in a clip, from ffmpeg's silence detector. */
function speechBounds(file) {
  const r = run("ffmpeg", ["-hide_banner", "-i", file, "-af", "silencedetect=noise=-45dB:d=0.05", "-f", "null", "-"]);
  const duration = probeDuration(file);
  const starts = [...r.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const from = starts[0] !== undefined && starts[0] < 0.02 ? (ends[0] ?? 0) : 0;
  // A silence that runs to the end of the clip is reported with its end at (or just before) EOF.
  const lastStart = starts[starts.length - 1];
  const lastEnd = ends[ends.length - 1] ?? 0;
  const trailing = lastStart !== undefined && (ends.length < starts.length || lastEnd >= duration - 0.02);
  const to = trailing ? lastStart : duration;
  return { from: Math.max(0, from - LEAD), to: Math.min(duration, to + TAIL) };
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(PARTS, { recursive: true });
  const tts = new MsEdgeTTS();
  await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
  const scenes = {};
  const durations = {};
  for (const [scene, def] of Object.entries(NARRATION)) {
    const parts = [];
    const words = [];
    const sentences = [];
    let cursor = 0;
    for (let i = 0; i < def.lines.length; i++) {
      const line = typeof def.lines[i] === "string" ? { text: def.lines[i] } : def.lines[i];
      const { mp3, words: bounds } = await speak(tts, line.text);
      const mp3File = path.join(PARTS, `${scene}-${i}.mp3`);
      await writeFile(mp3File, mp3);
      const { from, to } = speechBounds(mp3File);
      const last = i === def.lines.length - 1;
      const gap = last ? 0 : (line.beat ?? GAP);
      const wav = path.join(PARTS, `${scene}-${i}.wav`);
      const r = run("ffmpeg", [
        "-y", "-hide_banner", "-loglevel", "error", "-i", mp3File,
        "-af", `atrim=start=${from.toFixed(3)}:end=${to.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${(to - from - 0.02).toFixed(3)}:d=0.02,apad=pad_dur=${gap}`,
        "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav,
      ]);
      if (r.status !== 0) throw new Error(r.stderr);
      const length = probeDuration(wav);
      for (const w of alignWords(line.text, bounds)) {
        words.push({ w: w.w, s: Math.round((cursor + Math.max(0, w.s - from)) * 1000) / 1000, e: Math.round((cursor + Math.min(to - from, Math.max(0, w.e - from))) * 1000) / 1000 });
      }
      sentences.push({ text: line.text, start: Math.round(cursor * 1000) / 1000, end: Math.round((cursor + (to - from)) * 1000) / 1000 });
      cursor += length;
      parts.push(wav);
    }
    const list = path.join(PARTS, `${scene}.txt`);
    await writeFile(list, parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
    const out = path.join(OUT, `${scene}.wav`);
    const r = run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out]);
    if (r.status !== 0) throw new Error(r.stderr);
    const duration = Math.round(probeDuration(out) * 100) / 100;
    durations[scene] = duration;
    scenes[scene] = { duration, tail: def.tail ?? 0, sentences, words };
    console.log(`${scene.padEnd(11)} ${String(duration).padStart(6)}s  ${def.lines.length} sentence${def.lines.length === 1 ? "" : "s"}  ${words.length} words`);
  }
  tts.close();
  await writeFile(path.resolve("demo/narration.json"), JSON.stringify({ voice: VOICE, rate: RATE, gap: GAP, durations, scenes }, null, 2));
  const total = Object.values(durations).reduce((a, b) => a + b, 0);
  console.log(`Total narration ${total.toFixed(1)}s (${Object.keys(durations).length} scenes) → demo/narration.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
