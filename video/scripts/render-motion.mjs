// Renders the intro/outro motion graphics frame-by-frame (deterministic) and encodes 30fps clips.
// Usage: node video/scripts/render-motion.mjs [intro|outro]   (OUTRO_URL="alphapulse.xyz · github.com/you/alphapulse" to show links)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { VIDEO_ROOT, wordAt, voDuration } from "./lib/vo.mjs";

const FPS = 30;
export const INTRO = { offset: 0.6, duration: 22 };
export const OUTRO = { offset: 0.8, duration: 22 };
const CLIPS = path.join(VIDEO_ROOT, ".cache", "clips");
fs.mkdirSync(CLIPS, { recursive: true });

function timings(scene) {
  if (scene === "intro") {
    const o = INTRO.offset;
    const w = (re, n = 0) => wordAt("hook", re, n) + o;
    return {
      thousands: w(/^thousands/i),
      launch: w(/^launch/i),
      most: w(/^Most/),
      thin: w(/^thin/i),
      slippage: w(/^slippage/i),
      rug: w(/^rug/i),
      meet: w(/^Meet/),
      ai: w(/^AI/),
      built: w(/^built/i),
      end: INTRO.duration,
    };
  }
  const o = OUTRO.offset;
  const w = (re, n = 0) => wordAt("outro", re, n) + o;
  return {
    next: w(/^Next/),
    typescript: w(/^TypeScript/),
    solana: w(/^Solana/),
    coingecko: w(/^CoinGecko/),
    turns: w(/^turns/),
    noise: w(/^noise/),
    intelligence: w(/^intelligence/),
    try: w(/^Try/),
    end: OUTRO.duration,
    url: process.env.OUTRO_URL || "",
  };
}

async function render(scene) {
  const cfg = scene === "intro" ? INTRO : OUTRO;
  const vo = voDuration(scene === "intro" ? "hook" : "outro");
  if (vo + cfg.offset > cfg.duration) console.warn(`  ⚠ ${scene}: voiceover (${vo.toFixed(1)}s) overruns the scene`);
  const T = timings(scene);
  const framesDir = path.join(VIDEO_ROOT, ".cache", `frames-${scene}`);
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });

  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript((t) => (window.__T = t), T);
  await page.goto(`file://${path.join(VIDEO_ROOT, "scenes", "motion.html")}?scene=${scene}`);
  await page.waitForFunction(() => window.__ready);
  await page.evaluate(() => window.__ready);
  await page.waitForTimeout(500);

  const total = Math.round(cfg.duration * FPS);
  for (let i = 0; i < total; i++) {
    await page.evaluate((t) => window.renderAt(t), i / FPS);
    await page.screenshot({ path: path.join(framesDir, `f${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 94 });
    if (i % 150 === 0) process.stdout.write(`  ${scene} ${i}/${total}\r`);
  }
  await browser.close();
  const out = path.join(CLIPS, `${scene}.mp4`);
  execFileSync("ffmpeg", ["-y", "-v", "error", "-framerate", String(FPS), "-i", path.join(framesDir, "f%05d.jpg"),
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
  console.log(`${scene} clip: ${cfg.duration}s → ${path.relative(VIDEO_ROOT, out)}`);
}

const scenes = process.argv.slice(2).length ? process.argv.slice(2) : ["intro", "outro"];
for (const s of scenes) await render(s);
