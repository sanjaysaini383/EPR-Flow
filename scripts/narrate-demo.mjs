/**
 * Generates the demo film's narration with Microsoft Edge's neural voices (free, no key):
 *
 *   node scripts/narrate-demo.mjs            → demo/narration/<scene>.mp3 + demo/narration.json
 *
 * record-demo.mjs holds each scene at least as long as its narration; render-demo.mjs lays the
 * clips on the final timeline. DEMO_VOICE picks the voice (default en-IN-NeerjaNeural; try
 * en-US-AvaNeural, en-GB-SoniaNeural, en-IN-PrabhatNeural). Needs ffprobe on PATH.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const OUT = path.resolve("demo/narration");
const VOICE = process.env.DEMO_VOICE ?? "en-IN-NeerjaNeural";
const RATE = process.env.DEMO_RATE ?? "+10%";

/** Scene names must match record-demo.mjs. Keep each line under ~20 seconds of speech. */
export const NARRATION = {
  hook: "In India, producers must pay to recycle the plastic, electronics and batteries they sell, and prove it with recycler certificates. In 2024, CPCB found six lakh fake certificates at just four recyclers. Recycling you can't verify is just a story.",
  name: "EPRFlow turns producer responsibility into tonnes you can prove.",
  dashboard:
    "The dashboard shows how much of this year's obligation is fulfilled, what remains, and the penalty if it isn't. And the strip that matters most: what went out, what verifiably came back, and what the checks held back.",
  targets:
    "Targets are computed, not typed: from the company's own sales data and the rule in force, with the rule version behind every number. A new CPCB notification is a data update, not a software release.",
  extraction:
    "Certificates and invoices arrive as PDFs and photos. The AI reads them into a strict schema; the reviewer checks every value next to the document, low-confidence fields first. Nothing is saved until a person approves.",
  fraud:
    "Every certificate is checked before it can count: numbers claimed by another company, recyclers over capacity or suspended, identical files, impossible dates. This one was double-sold, so approval is blocked.",
  impact:
    "This is the page the product exists for. Placed on market. Target. Verifiably recycled. Held back by the checks. Still unproven. Without the checks, those held-back tonnes would reach the regulator as recycling that never happened.",
  reports: "When the year closes, the CPCB annual return is one click, from verified data.",
  calendar: "Deadlines come with reminders, and every change is logged.",
  consultant: "Consultants see every client, riskiest first.",
  stack:
    "Next.js and TypeScript. Postgres on Neon through Prisma. A pure, unit-tested domain layer. Gemini or Claude read documents; people approve. Deployed on Vercel.",
  close: "EPRFlow. Recycling you can prove.",
};

async function main() {
  await mkdir(OUT, { recursive: true });
  const tts = new MsEdgeTTS();
  await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
  const durations = {};
  for (const [scene, text] of Object.entries(NARRATION)) {
    const { audioStream } = tts.toStream(text, { rate: RATE, pitch: "+0Hz" });
    const chunks = [];
    for await (const chunk of audioStream) chunks.push(chunk);
    const file = path.join(OUT, `${scene}.mp3`);
    await writeFile(file, Buffer.concat(chunks));
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
    durations[scene] = Math.round(Number(probe.stdout.trim()) * 100) / 100;
    console.log(`${scene.padEnd(11)} ${durations[scene]}s`);
  }
  tts.close();
  await writeFile(path.resolve("demo/narration.json"), JSON.stringify({ voice: VOICE, rate: RATE, durations }, null, 2));
  const total = Object.values(durations).reduce((a, b) => a + b, 0);
  console.log(`Total narration ${total.toFixed(1)}s (${Object.keys(durations).length} scenes) → demo/narration.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
