/**
 * Turns the raw recording into the final film:
 *
 *   node scripts/render-demo.mjs            → docs/eprflow-demo.mp4
 *
 * Reads demo/timeline.json (from record-demo.mjs: loading gaps to cut, where each scene starts,
 * sound cues) and demo/narration.json (from narrate-demo.mjs: word times). Then:
 *   - lays each scene's narration at its start and masters the voice (EQ, de-ess, compression);
 *   - burns word-synced captions (libass) from the word times;
 *   - synthesises a minimal electronic bed (no download, no licence) that ducks under the voice
 *     and swells for the hook and the close — DEMO_MUSIC=track.mp3 uses your own track instead;
 *   - synthesises the sound effects (whoosh, tick, alert, ping) and places them on the cues;
 *   - normalises the mix to -14 LUFS (two-pass loudnorm) and encodes H.264 + AAC.
 * Needs ffmpeg and ffprobe on PATH.
 */
import { access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";

const IN = path.resolve("demo/eprflow-demo.webm");
const OUT = process.argv[2] ?? path.resolve("docs/eprflow-demo.mp4");
const FPS = 25;
const W = 1440;
const H = 900;
const TARGET_LUFS = -14;

const exists = (f) => access(f).then(() => true, () => false);
const ffmpeg = (args) => spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { encoding: "utf8" });
const must = (r, what) => {
  if (r.status !== 0) {
    console.error(r.stderr?.split("\n").slice(-30).join("\n"));
    throw new Error(`${what} failed`);
  }
  return r;
};

// ── Captions: short lines, the spoken word turns white as it is said ───────────────────
const assTime = (t) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
function captionLines(scenes, narration) {
  const lines = [];
  for (const scene of scenes) {
    const n = narration.scenes?.[scene.name];
    if (!n) continue;
    let line = [];
    const flush = () => {
      if (line.length) lines.push(line);
      line = [];
    };
    for (let i = 0; i < n.words.length; i++) {
      const w = { ...n.words[i], s: scene.start + n.words[i].s, e: scene.start + n.words[i].e };
      const chars = line.reduce((a, x) => a + x.w.length + 1, 0);
      if (line.length && (line.length >= 7 || chars + w.w.length > 38 || w.s - line[line.length - 1].e > 0.7)) flush();
      line.push(w);
      if (/[.!?;:]$/.test(w.w)) flush();
    }
    flush();
  }
  return lines;
}
function buildAss(lines) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Segoe UI,27,&H00FFFFFF,&H00A9B0B8,&H00000000,&H5C0B0E12,-1,0,0,0,100,100,0,0,4,9,0,2,40,40,16,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const events = lines.map((line, i) => {
    const start = line[0].s;
    const lastEnd = line[line.length - 1].e;
    const next = lines[i + 1]?.[0].s ?? Infinity;
    const end = Math.min(next - 0.02, lastEnd + 0.9, Math.max(lastEnd + 0.25, next - 0.02));
    const text = line
      .map((w, j) => {
        const until = j + 1 < line.length ? line[j + 1].s : w.e;
        return `{\\k${Math.max(1, Math.round((until - w.s) * 100))}}${w.w.replace(/[{}]/g, "")}`;
      })
      .join(" ");
    return `Dialogue: 0,${assTime(start)},${assTime(end)},Cap,,0,0,0,,${text}`;
  });
  return head + events.join("\n") + "\n";
}

// ── Sound effects, synthesised once into demo/sfx ─────────────────────────────────────
const SFX = {
  whoosh: { expr: "(random(0)-0.5)*1.6*exp(-pow((t-0.17)*7.5,2))", d: 0.55, post: "highpass=f=350,lowpass=f=2600", gain: 2.4 },
  zoom: { expr: "(random(0)-0.5)*1.2*exp(-pow((t-0.12)*11,2))", d: 0.4, post: "highpass=f=600,lowpass=f=3200", gain: 1.1 },
  tick: { expr: "0.7*sin(2*PI*2300*t)*exp(-t*150)+0.35*sin(2*PI*1150*t)*exp(-t*95)", d: 0.12, post: "lowpass=f=9000", gain: 0.12 },
  alert: { expr: "0.55*sin(2*PI*98*t)*exp(-t*5)+0.3*sin(2*PI*196*t)*exp(-t*6.5)+0.22*sin(2*PI*587*t)*exp(-t*3.5)*gt(t,0.04)", d: 1.3, post: "lowpass=f=5000", gain: 0.5 },
  ping: { expr: "0.42*sin(2*PI*1046.5*t)*exp(-t*5)+0.3*sin(2*PI*1568*t)*exp(-(t-0.11)*5)*gt(t,0.11)", d: 0.9, post: "lowpass=f=9000", gain: 0.3 },
};
async function sfxFiles() {
  const dir = path.resolve("demo/sfx");
  await mkdir(dir, { recursive: true });
  const files = {};
  for (const [name, s] of Object.entries(SFX)) {
    const f = path.join(dir, `${name}.wav`);
    if (!(await exists(f))) must(ffmpeg(["-f", "lavfi", "-i", `aevalsrc='${s.expr}':s=48000:d=${s.d}`, "-af", `${s.post},afade=t=out:st=${(s.d - 0.05).toFixed(2)}:d=0.05`, "-c:a", "pcm_s16le", f]), `sfx ${name}`);
    files[name] = f;
  }
  return files;
}

// ── Music: a minimal electronic bed — pad, soft pluck arpeggio, sub pulse — at 100 BPM ────
function musicExpr(end, hookEnd, closeStart) {
  const BAR = 2.4; // 100 BPM, 4/4
  const chords = [
    [110, 130.81, 164.81, 196], // Am7
    [87.31, 110, 130.81, 164.81], // Fmaj7
    [130.81, 164.81, 196, 246.94], // Cmaj7
    [98, 123.47, 146.83, 164.81], // G6
  ];
  const chordLen = BAR * 2;
  const pick = (k, mul = 1) => `if(eq(ld(0),0),${chords[0][k] * mul},if(eq(ld(0),1),${chords[1][k] * mul},if(eq(ld(0),2),${chords[2][k] * mul},${chords[3][k] * mul})))`;
  const chord = `st(0,mod(floor(t/${chordLen}),4))`;
  const attack = `min(1,mod(t,${chordLen})/0.9)`;
  const pad = `(${attack})*(0.085*sin(2*PI*(${pick(0)})*t)+0.07*sin(2*PI*(${pick(1)})*t+0.3*sin(2*PI*0.09*t))+0.06*sin(2*PI*(${pick(2)})*t)*(0.7+0.3*sin(2*PI*0.07*t))+0.045*sin(2*PI*(${pick(3)})*t)*(0.6+0.4*sin(2*PI*0.05*t+1)))`;
  const sub = `0.14*sin(2*PI*(${pick(0, 0.5)})*t)*exp(-mod(t,1.2)*3.2)`;
  // The pluck arpeggio starts when the product appears and rests again over the closing card.
  const step = `st(1,mod(floor(t/0.3),8))`;
  const arpNote = `if(lt(ld(1),1),${pick(0, 2)},if(lt(ld(1),2),${pick(2, 2)},if(lt(ld(1),3),${pick(1, 2)},if(lt(ld(1),4),${pick(3, 2)},if(lt(ld(1),5),${pick(2, 2)},if(lt(ld(1),6),${pick(3, 4)},if(lt(ld(1),7),${pick(1, 2)},${pick(2, 2)})))))))`;
  const arpOn = `if(lt(t,${hookEnd.toFixed(2)}),0,if(gt(t,${closeStart.toFixed(2)}),0,1))`;
  const arp = `(${arpOn})*0.11*(sin(2*PI*(${arpNote})*t)+0.3*sin(4*PI*(${arpNote})*t))*exp(-mod(t,0.3)*8)`;
  const hat = `(${arpOn})*0.035*(random(0)-0.5)*exp(-mod(t+0.15,0.3)*45)`;
  // Level automation: the hook sits a little higher (tension), the body lower, the close swells.
  const level = `if(lt(t,${hookEnd.toFixed(2)}),1.0,if(lt(t,${(hookEnd + 3).toFixed(2)}),1.0-0.3*(t-${hookEnd.toFixed(2)})/3,if(gt(t,${closeStart.toFixed(2)}),0.7+0.5*min(1,(t-${closeStart.toFixed(2)})/2.5),0.7)))`;
  return {
    low: `${chord};${step};${pad}+${sub}`,
    high: `${chord};${step};${arp}+${hat}`,
    level,
    end,
  };
}

async function main() {
  const timeline = JSON.parse(await readFile(path.resolve("demo/timeline.json"), "utf8"));
  const narration = await readFile(path.resolve("demo/narration.json"), "utf8").then(JSON.parse, () => ({ durations: {}, scenes: {} }));
  const { cuts, scenes, end } = timeline;
  const events = timeline.events ?? [];
  const sceneStart = (name) => scenes.find((s) => s.name === name)?.start;
  const hookEnd = sceneStart("name") ?? sceneStart("dashboard") ?? 20;
  const closeStart = sceneStart("close") ?? Math.max(0, end - 4);

  // 1. Captions
  const lines = captionLines(scenes, narration);
  await writeFile(path.resolve("demo/captions.ass"), buildAss(lines));
  const fontsDir = path.resolve("demo/fonts");
  await mkdir(fontsDir, { recursive: true });
  for (const f of ["segoeui.ttf", "segoeuib.ttf"]) {
    const src = path.join(process.env.WINDIR ?? "C:/Windows", "Fonts", f);
    if ((await exists(src)) && !(await exists(path.join(fontsDir, f)))) await copyFile(src, path.join(fontsDir, f));
  }

  // 2. Audio mix (voice + sound effects + bed) → demo/mix.wav
  const inputs = [];
  const filters = [];
  const addInput = (...args) => {
    inputs.push(...args);
    return inputs.filter((a) => a === "-i").length - 1;
  };
  const voices = [];
  for (const scene of scenes) {
    const file = path.resolve("demo/narration", `${scene.name}.wav`);
    if (!(await exists(file))) continue;
    const i = addInput("-i", file);
    filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${Math.max(0, Math.round(scene.start * 1000))}:all=1[n${i}]`);
    voices.push(`[n${i}]`);
  }
  const hasVoice = voices.length > 0;
  if (hasVoice) {
    filters.push(
      `${voices.join("")}amix=inputs=${voices.length}:normalize=0,` +
        "highpass=f=85,equalizer=f=240:width_type=q:w=1.2:g=-2.5,equalizer=f=160:width_type=q:w=1:g=1.5,equalizer=f=3200:width_type=q:w=1.1:g=2," +
        "deesser=i=0.25,acompressor=threshold=-21dB:ratio=2.6:attack=5:release=90:makeup=4,alimiter=limit=0.92:level=0[voice]",
    );
  }
  const sfx = await sfxFiles();
  const fx = [];
  for (const e of events) {
    const file = sfx[e.sfx];
    if (!file) continue;
    const i = addInput("-i", file);
    filters.push(`[${i}:a]volume=${SFX[e.sfx].gain},adelay=${Math.max(0, Math.round(e.t * 1000))}:all=1[f${i}]`);
    fx.push(`[f${i}]`);
  }
  const music = process.env.DEMO_MUSIC;
  const m = musicExpr(end, hookEnd, closeStart);
  if (music) {
    const i = addInput("-stream_loop", "-1", "-i", path.resolve(music));
    filters.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,atrim=0:${end},volume='${m.level}':eval=frame,volume=0.45[bedraw]`);
  } else {
    filters.push(`aevalsrc='${m.low}':s=48000:d=${end.toFixed(2)},lowpass=f=1100,aecho=0.7:0.4:420:0.18[low]`);
    filters.push(`aevalsrc='${m.high}':s=48000:d=${end.toFixed(2)},highpass=f=300,lowpass=f=7000,aecho=0.6:0.35:300:0.25[high]`);
    filters.push(`[low][high]amix=inputs=2:normalize=0,volume='${m.level}':eval=frame,afade=t=in:d=1.5,afade=t=out:st=${Math.max(0, end - 2.5).toFixed(2)}:d=2.5,volume=4.4[bedraw]`);
  }
  if (hasVoice) {
    filters.push("[voice]asplit=2[voice1][voice2]");
    const tap = process.env.DEMO_STEMS ? ";[bed0]asplit=2[bed][bedtap]" : ";[bed0]anull[bed]";
    if (process.env.DEMO_STEMS) filters.push("[bedraw]asplit=2[bedraw][rawtap]");
    filters.push(`[bedraw][voice2]sidechaincompress=threshold=0.03:ratio=2:attack=25:release=500:makeup=1[bed0]${tap}`);
    const stems = ["[bed]", "[voice1]", ...fx];
    filters.push(`${stems.join("")}amix=inputs=${stems.length}:normalize=0,aformat=channel_layouts=stereo[mix]`);
  } else {
    const stems = ["[bedraw]", ...fx];
    filters.push(`${stems.join("")}amix=inputs=${stems.length}:normalize=0,aformat=channel_layouts=stereo[mix]`);
  }
  const mixFile = path.resolve("demo/mix.wav");
  const tapOut = process.env.DEMO_STEMS && hasVoice
    ? ["-map", "[bedtap]", "-t", end.toFixed(2), "-c:a", "pcm_s16le", path.resolve("demo/bed-ducked.wav"), "-map", "[rawtap]", "-t", end.toFixed(2), "-c:a", "pcm_s16le", path.resolve("demo/bed-raw.wav")]
    : [];
  must(ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", "[mix]", "-t", end.toFixed(2), "-c:a", "pcm_s16le", mixFile, ...tapOut]), "audio mix");


  // 3. Loudness: measure, then normalise to the target in the final encode
  const measure = spawnSync("ffmpeg", ["-hide_banner", "-i", mixFile, "-af", `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"], { encoding: "utf8" });
  const json = measure.stderr.slice(measure.stderr.lastIndexOf("{"), measure.stderr.lastIndexOf("}") + 1);
  const stats = JSON.parse(json);
  const loudnorm = `loudnorm=I=${TARGET_LUFS}:TP=-1.5:LRA=11:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true:print_format=summary`;

  // 4. Video: drop the loading gaps, burn the captions, encode
  const drop = cuts.map(([a, b]) => `between(t,${a.toFixed(2)},${b.toFixed(2)})`).join("+");
  const ass = (p) => p.replace(/\\/g, "/").replace(/:/g, "\\:");
  const vf = `[0:v]select='not(${drop})',setpts=N/${FPS}/TB,format=yuv420p,ass=filename='${ass(path.resolve("demo/captions.ass"))}':fontsdir='${ass(fontsDir)}'[v]`;
  const args = ["-i", IN, "-i", mixFile, "-filter_complex", `${vf};[1:a]${loudnorm},aresample=48000[a]`, "-map", "[v]", "-map", "[a]", "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-c:a", "aac", "-b:a", "192k", "-t", end.toFixed(2), "-movflags", "+faststart", OUT];
  const r = spawnSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "warning", "-stats", ...args], { stdio: ["ignore", "inherit", "pipe"], encoding: "utf8" });
  if (r.status !== 0) {
    console.error(r.stderr.split("\n").slice(-25).join("\n"));
    process.exit(r.status ?? 1);
  }
  const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "default=nw=1", OUT], { encoding: "utf8" });
  console.log(`Wrote ${OUT}\n${probe.stdout.trim()}\n${lines.length} caption lines · ${events.length} sound cues · music ${music ? path.basename(music) : "synthesised"} · loudness ${stats.input_i} → ${TARGET_LUFS} LUFS`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
