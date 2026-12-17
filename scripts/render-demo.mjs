/**
 * Turns the raw recording into the final film:
 *
 *   node scripts/render-demo.mjs            → docs/eprflow-demo.mp4
 *
 * Reads demo/timeline.json (written by record-demo.mjs): the loading gaps to cut and where
 * each scene starts on the final timeline. Lays the narration clips from demo/narration/ at
 * those points, adds a soft synthesized music bed that ducks under the voice, and encodes
 * H.264 + AAC. Needs ffmpeg on PATH. DEMO_MUSIC=path/to/track.mp3 replaces the synthesized bed.
 */
import { access, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const IN = path.resolve("demo/eprflow-demo.webm");
const OUT = process.argv[2] ?? path.resolve("docs/eprflow-demo.mp4");
const FPS = 25;

const exists = (f) => access(f).then(() => true, () => false);

async function main() {
  const timeline = JSON.parse(await readFile(path.resolve("demo/timeline.json"), "utf8"));
  const { cuts, scenes, end } = timeline;
  const drop = cuts.map(([a, b]) => `between(t,${a.toFixed(2)},${b.toFixed(2)})`).join("+");

  const inputs = ["-i", IN];
  const filters = [`[0:v]select='not(${drop})',setpts=N/${FPS}/TB,format=yuv420p[v]`];
  const voices = [];
  for (const scene of scenes) {
    const file = path.resolve("demo/narration", `${scene.name}.mp3`);
    if (!(await exists(file))) continue;
    const i = inputs.length / 2;
    inputs.push("-i", file);
    const ms = Math.max(0, Math.round(scene.start * 1000));
    filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${ms}:all=1[n${i}]`);
    voices.push(`[n${i}]`);
  }
  const hasVoice = voices.length > 0;
  if (hasVoice) filters.push(`${voices.join("")}amix=inputs=${voices.length}:normalize=0,dynaudnorm=g=7:m=4,volume=1.0[voice]`);

  // Music: the person's track, or a slow A-major pad synthesised on the fly (no download, no licence).
  const music = process.env.DEMO_MUSIC;
  if (music) {
    const i = inputs.length / 2;
    inputs.push("-stream_loop", "-1", "-i", path.resolve(music));
    filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:${end},volume=0.35[bed]`);
  } else {
    const pad =
      "0.10*sin(2*PI*110*t)" +
      "+0.07*sin(2*PI*164.81*t+0.4*sin(2*PI*0.08*t))" +
      "+0.05*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.05*t))" +
      "+0.05*sin(2*PI*185*t)*(0.5+0.5*sin(2*PI*0.02*t+3))" +
      "+0.04*sin(2*PI*329.63*t)*(0.5+0.5*sin(2*PI*0.031*t+1))" +
      "+0.03*sin(2*PI*55*t)";
    filters.push(
      `aevalsrc='${pad}':s=48000:d=${end.toFixed(2)},lowpass=f=900,tremolo=f=0.15:d=0.25,aecho=0.8:0.5:500:0.2,afade=t=in:d=3,afade=t=out:st=${Math.max(0, end - 4).toFixed(2)}:d=4,volume=0.55[bed]`,
    );
  }
  if (hasVoice) {
    filters.push(`[voice]asplit[voice1][voice2]`);
    filters.push(`[bed][voice2]sidechaincompress=threshold=0.02:ratio=8:attack=30:release=900[ducked]`);
    filters.push(`[ducked][voice1]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]`);
  } else {
    filters.push(`[bed]alimiter=limit=0.95[a]`);
  }

  const args = ["-y", ...inputs, "-filter_complex", filters.join(";"), "-map", "[v]", "-map", "[a]", "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-t", end.toFixed(2), "-movflags", "+faststart", OUT];
  console.log("ffmpeg", args.map((a) => (a.includes(" ") || a.includes(";") ? `"${a.slice(0, 60)}…"` : a)).join(" "));
  const r = spawnSync("ffmpeg", args, { stdio: ["ignore", "inherit", "pipe"], encoding: "utf8" });
  if (r.status !== 0) {
    console.error(r.stderr.split("\n").slice(-25).join("\n"));
    process.exit(r.status ?? 1);
  }
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "default=nw=1", OUT], { encoding: "utf8" });
  console.log(`Wrote ${OUT}\n${probe.stdout.trim()}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
