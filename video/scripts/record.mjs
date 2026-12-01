// Records the live app scenes, synced to voiceover word timestamps.
// Usage: node video/scripts/record.mjs [screener|rwa|scanner|proof ...]   (APP_URL defaults to http://localhost:3470)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { Recorder, clickOn, hoverOn, smoothScroll, typeSlow } from "./lib/recorder.mjs";
import { VIDEO_ROOT, voDuration } from "./lib/vo.mjs";

const APP = process.env.APP_URL || "http://localhost:3470";
const OFF = 1.0; // voiceover starts 1s into each app scene
const CACHE = path.join(VIDEO_ROOT, ".cache");
const CLIPS = path.join(CACHE, "clips");
fs.mkdirSync(CLIPS, { recursive: true });
const only = process.argv.slice(2);
const want = (name) => only.length === 0 || only.includes(name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- browser with demo wallet + studio helpers -------------------------------------------------
const burner = JSON.parse(fs.readFileSync(path.join(CACHE, "burner.json"), "utf8"));
const walletInit =
  fs.readFileSync(path.join(import.meta.dirname, "demo-wallet.js"), "utf8") +
  `\ninstallDemoWallet(${JSON.stringify({
    address: burner.publicKey,
    publicKey: burner.secretKey.slice(32),
    pkcs8: [...Buffer.from("302e020100300506032b657004220420", "hex"), ...burner.secretKey.slice(0, 32)],
  })});`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: "dark" });
  await ctx.addInitScript({ content: walletInit });
  await ctx.addInitScript({ path: path.join(import.meta.dirname, "studio.js") });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  pageerror:", e.message.slice(0, 160)));
  return page;
}
const at = (rec, voTime) => rec.at(voTime + OFF);
const studio = (page, fn, arg) => page.evaluate(fn, arg);
const noSkeleton = (page, sel) => page.waitForFunction((s) => document.querySelector(s) && !document.querySelector(`${s} .skeleton`), sel, { timeout: 60_000 });

// ---- Scene: Screener ---------------------------------------------------------------------------
async function screener() {
  const page = await newPage();
  await page.goto(`${APP}/`, { waitUntil: "networkidle" });
  await noSkeleton(page, 'section[aria-label="Live market KPIs"]');
  await page.waitForFunction(() => document.querySelectorAll("#screener tbody tr").length > 10, null, { timeout: 60_000 });
  await page.mouse.move(1500, 760);
  await sleep(800);

  const rec = new Recorder(page, path.join(CACHE, "frames-screener"));
  await rec.start();
  const kpis = page.locator('section[aria-label="Live market KPIs"] > div');

  await at(rec, 0.3);
  await hoverOn(page, kpis.nth(0));
  await at(rec, 1.6);
  await hoverOn(page, kpis.nth(1));
  await at(rec, 2.6);
  await hoverOn(page, kpis.nth(2));
  await studio(page, () => window.__studio.highlight('section[aria-label="Live market KPIs"] > div:nth-child(3)'));
  await at(rec, 4.2);
  await hoverOn(page, kpis.nth(3));
  await at(rec, 5.2);
  await studio(page, () => window.__studio.clearHighlights());

  await clickOn(page, page.getByRole("tab", { name: /^Trending/ }));
  await at(rec, 7.6);
  await clickOn(page, page.getByRole("tab", { name: /^High Risk Alerts/ }));
  await at(rec, 9.6);
  await clickOn(page, page.getByRole("tab", { name: /^All Pools/ }));

  await at(rec, 10.2);
  await smoothScroll(page, { top: 330, duration: 1100 });
  const row = page.locator("#screener tbody tr").nth(2);
  await at(rec, 11.4);
  await hoverOn(page, row.locator("td").nth(1));
  await at(rec, 12.8);
  await hoverOn(page, row.locator("td").nth(4));
  await at(rec, 13.8);
  await hoverOn(page, row.locator("td").nth(5));
  await at(rec, 15.6);
  await hoverOn(page, row.locator("td").nth(6));
  await studio(page, () => {
    document.querySelectorAll("#screener tbody tr").forEach((tr, i) => i < 6 && window.__studio.highlight(tr.querySelectorAll("td")[6]?.firstElementChild));
  });

  await at(rec, 17.0);
  await studio(page, () => window.__studio.clearHighlights());
  await smoothScroll(page, { top: 90, duration: 700 });
  await clickOn(page, page.locator('input[aria-label="Search pools"]'), { steps: 22 });
  await typeSlow(page, "TRUMP", 110);
  await sleep(400);
  const trumpRow = page.locator("#screener tbody tr").filter({ hasText: "METEORA" }).filter({ hasText: "USDC" }).filter({ hasText: "TRUMP" }).first();
  await at(rec, 19.6);
  await clickOn(page, trumpRow.getByRole("button", { name: "Inspect" }), { steps: 30 });

  const dialog = '[aria-labelledby="token-modal-title"]';
  const scroller = `${dialog} .overflow-y-auto`;
  await rec.cut(async () => {
    await page.waitForSelector(`${dialog} svg[role="img"]`, { timeout: 60_000 });
    await page.waitForFunction((d) => /confidence|AI analysis unavailable/.test(document.querySelector(d)?.textContent ?? ""), dialog, { timeout: 90_000 });
    await sleep(300);
  });

  await at(rec, 21.4);
  await clickOn(page, page.locator(dialog).getByRole("tab", { name: "7D" }), { steps: 22 });
  await rec.cut(async () => {
    await page.waitForFunction((d) => !document.querySelector(`${d} .skeleton.h-\\[190px\\]`), dialog, { timeout: 60_000 });
    await sleep(250);
  });
  await at(rec, 22.4);
  await studio(page, () => window.__studio.zoom('[aria-labelledby="token-modal-title"]', '[aria-labelledby="token-modal-title"] .card', 1.1));
  await at(rec, 23.0);
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const chips = [...el.querySelectorAll("span")].find((x) => x.textContent?.startsWith("$1K impact"));
    chips?.parentElement && window.__studio.highlight(chips.parentElement);
  }, scroller);
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const chips = el.querySelector(".__hl");
    if (chips) el.scrollTo({ top: chips.offsetTop - 420, behavior: "smooth" });
  }, scroller);
  await at(rec, 25.6);
  await studio(page, () => window.__studio.clearHighlights());
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const label = [...el.querySelectorAll(".stat-label")].find((x) => x.textContent?.includes("Risk score breakdown"));
    if (label) {
      window.__studio.highlight(label.parentElement);
      el.scrollTo({ top: label.parentElement.offsetTop - 300, behavior: "smooth" });
    }
  }, scroller);
  await at(rec, 27.4);
  await studio(page, () => window.__studio.clearHighlights());
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const ai = [...el.querySelectorAll("span")].find((x) => x.textContent === "AI Analysis")?.closest(".rounded-xl");
    if (ai) {
      el.scrollTo({ top: ai.offsetTop - 120, behavior: "smooth" });
      window.__studio.highlight(ai);
    }
  }, scroller);
  await at(rec, 31.6);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "screener.mp4"), voDuration("screener") + OFF + 1.5);
  console.log(`screener clip: ${d.toFixed(2)}s`);
  await page.context().close();
}

// ---- Scene: RWA ---------------------------------------------------------------------------------
async function rwa() {
  const page = await newPage();
  await page.goto(`${APP}/rwa`, { waitUntil: "networkidle" });
  await noSkeleton(page, 'section[aria-label="Sector benchmarks"]');
  await page.waitForFunction(() => document.querySelectorAll("tbody tr").length > 10, null, { timeout: 60_000 });
  await page.mouse.move(1500, 800);
  await sleep(800);

  const rec = new Recorder(page, path.join(CACHE, "frames-rwa"));
  await rec.start();
  const cards = page.locator('section[aria-label="Sector benchmarks"] > div');
  await at(rec, 0.5);
  await hoverOn(page, cards.nth(0));
  await at(rec, 2.6);
  await hoverOn(page, cards.nth(1));
  await at(rec, 4.2);
  await hoverOn(page, cards.nth(2));
  await at(rec, 6.6);
  await smoothScroll(page, { top: 140, duration: 900 });
  await at(rec, 10.4);
  await hoverOn(page, cards.nth(3));
  await studio(page, () => window.__studio.highlight('section[aria-label="Sector benchmarks"] > div:nth-child(4)'));
  await at(rec, 12.9);
  await studio(page, () => window.__studio.clearHighlights());
  await smoothScroll(page, { top: 640, duration: 1100 });
  await at(rec, 13.7);
  const rows = page.locator("tbody tr");
  await hoverOn(page, rows.nth(1).locator("td").nth(6));
  await studio(page, () => {
    document.querySelectorAll("tbody tr").forEach((tr, i) => i < 7 && window.__studio.highlight(tr.querySelectorAll("td")[6]?.firstElementChild));
  });
  await at(rec, 15.3);
  await studio(page, () => window.__studio.clearHighlights());
  await hoverOn(page, rows.nth(2).locator("td").nth(7));
  await at(rec, 16.3);
  await clickOn(page, rows.filter({ hasText: "Quant" }).first().locator("td").nth(1), { steps: 26 });

  const dialog = '[aria-labelledby="rwa-modal-title"]';
  const scroller = `${dialog} .overflow-y-auto`;
  await rec.cut(async () => {
    await page.waitForSelector(`${dialog} svg[role="img"]`, { timeout: 60_000 });
    await page.waitForFunction((d) => /confidence|AI analysis unavailable/.test(document.querySelector(d)?.textContent ?? ""), dialog, { timeout: 90_000 });
    await sleep(300);
  });
  const waitChart = () =>
    rec.cut(async () => {
      await page.waitForFunction((d) => !document.querySelector(`${d} .skeleton.h-\\[190px\\]`), dialog, { timeout: 60_000 });
      await sleep(250);
    });
  await at(rec, 17.4);
  await clickOn(page, page.locator(dialog).getByRole("tab", { name: "30D" }), { steps: 20 });
  await waitChart();
  await at(rec, 18.6);
  await clickOn(page, page.locator(dialog).getByRole("tab", { name: "1Y" }), { steps: 16 });
  await waitChart();
  await at(rec, 19.6);
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const ai = [...el.querySelectorAll("span")].find((x) => x.textContent === "AI Analysis")?.closest(".rounded-xl");
    if (ai) {
      el.scrollTo({ top: ai.offsetTop - 110, behavior: "smooth" });
      window.__studio.highlight(ai);
    }
  }, scroller);
  await page.mouse.move(1500, 980, { steps: 20 });
  await at(rec, 25.0);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "rwa.mp4"), voDuration("rwa") + OFF + 1.5);
  console.log(`rwa clip: ${d.toFixed(2)}s`);
  await page.context().close();
}

// ---- Scene: Scanner -----------------------------------------------------------------------------
async function scanner() {
  const page = await newPage();
  await page.goto(`${APP}/scanner`, { waitUntil: "networkidle" });
  await page.mouse.move(1400, 700);
  await sleep(1200);

  const rec = new Recorder(page, path.join(CACHE, "frames-scanner"));
  await rec.start();

  await at(rec, 3.4);
  await clickOn(page, page.locator(".wallet-adapter-button-trigger").first(), { steps: 30 });
  await page.waitForSelector(".wallet-adapter-modal-list", { timeout: 10_000 });
  await at(rec, 4.6);
  await clickOn(page, page.locator(".wallet-adapter-modal-list li", { hasText: "Demo Wallet" }), { steps: 22 });
  await page.waitForFunction(() => !document.querySelector(".wallet-adapter-modal"), null, { timeout: 10_000 }).catch(() => {});

  await at(rec, 5.8);
  await clickOn(page, page.getByRole("button", { name: /Sample wallet B/ }), { steps: 28 });
  // Let the "Reading SPL…/Pricing…" steps play while the VO describes them, then cut any remaining wait.
  const done = () => page.waitForSelector('section[aria-label="Scan summary"] .font-mono.text-xl, section[aria-label="Scan summary"] .font-mono.sm\\:text-2xl', { timeout: 120_000 });
  const finished = await Promise.race([done().then(() => true), sleep(Math.max(0, (15.4 + OFF - rec.vt) * 1000)).then(() => false)]);
  if (!finished) await rec.cut(async () => {
    await done();
    await page.waitForFunction(() => !document.querySelector('section[aria-label="Scan summary"] .skeleton'), null, { timeout: 120_000 });
  });
  await at(rec, 15.8);
  const summary = page.locator('section[aria-label="Scan summary"] > div');
  await hoverOn(page, summary.nth(0));
  await at(rec, 16.6);
  await hoverOn(page, summary.nth(1));
  await studio(page, () => window.__studio.highlight('section[aria-label="Scan summary"] > div:nth-child(2)'));

  await at(rec, 19.8);
  await studio(page, () => window.__studio.clearHighlights());
  await page.evaluate(() => {
    const card = [...document.querySelectorAll("span")].find((x) => x.textContent === "AI Portfolio Analysis")?.closest(".rounded-xl");
    if (card) window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  });
  await rec.cut(async () => {
    await page.waitForFunction(() => {
      const card = [...document.querySelectorAll("span")].find((x) => x.textContent === "AI Portfolio Analysis")?.closest(".rounded-xl");
      return card && /confidence|AI analysis unavailable/.test(card.textContent ?? "");
    }, null, { timeout: 90_000 });
    await page.evaluate(() => {
      const card = [...document.querySelectorAll("span")].find((x) => x.textContent === "AI Portfolio Analysis")?.closest(".rounded-xl");
      if (card) window.scrollTo({ top: card.getBoundingClientRect().top + window.scrollY - 90 });
    });
    await sleep(300);
  });
  await studio(page, () => {
    const card = [...document.querySelectorAll("span")].find((x) => x.textContent === "AI Portfolio Analysis")?.closest(".rounded-xl");
    window.__studio.highlight(card);
  });

  await at(rec, 23.2);
  await studio(page, () => window.__studio.clearHighlights());
  await page.evaluate(() => {
    const table = document.querySelector("table.data-table");
    if (table) window.scrollTo({ top: table.getBoundingClientRect().top + window.scrollY - 160, behavior: "smooth" });
  });
  await sleep(900);
  // Prefer LONG-TAIL rows; fall back to the next rows down.
  const watchButtons = page.locator("table.data-table tbody tr").filter({ hasText: "LONG-TAIL" }).getByRole("button", { name: /to watchlist/ });
  const fallbacks = page.locator("table.data-table tbody tr").getByRole("button", { name: /to watchlist/ });
  const targets = (await watchButtons.count()) >= 3 ? watchButtons : fallbacks;
  for (let i = 0; i < 3; i++) {
    await at(rec, 23.8 + i * 0.6);
    // A clicked button relabels to "Remove … from watchlist", so the next target is always the first match.
    await clickOn(page, targets.first(), { steps: 16, pauseBefore: 60 });
  }

  await at(rec, 25.8);
  const memoBox = () => [...document.querySelectorAll(".stat-label")].find((x) => x.textContent?.includes("SHA-256 Memo"))?.closest(".rounded-lg");
  await page.evaluate(`(${memoBox.toString()})()?.scrollIntoView({ block: "center", behavior: "smooth" })`);
  await sleep(700);
  await page.evaluate(`(() => { const box = (${memoBox.toString()})(); window.__studio.highlight(box); window.__studio.zoom("main", box, 1.18); })()`);

  await at(rec, 28.4);
  await studio(page, () => {
    window.__studio.clearHighlights();
    window.__studio.zoom("main", null, 1);
  });
  await sleep(500);
  await clickOn(page, page.getByRole("button", { name: /Commit Watchlist On-Chain/ }), { steps: 24 });
  await rec.cut(async () => {
    await page.waitForFunction(() => /committed on Solana Devnet|Request was rejected|Not enough|failed/i.test(document.querySelector('[role="status"]')?.textContent ?? ""), null, { timeout: 90_000 });
    await sleep(300);
  });
  const status = await page.locator('[role="status"]').innerText();
  const href = await page.locator('[role="status"] a').getAttribute("href").catch(() => null);
  console.log("  commit status:", status.replace(/\n/g, " | "));
  await studio(page, () => window.__studio.highlight('[role="status"]'));
  await page.mouse.move(1650, 1000, { steps: 20 });
  await at(rec, 33.6);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "scanner.mp4"), voDuration("scanner") + OFF + 1.5);
  console.log(`scanner clip: ${d.toFixed(2)}s`);
  if (href) fs.writeFileSync(path.join(CACHE, "last-proof.txt"), href.match(/tx\/([^?]+)/)?.[1] ?? "");
  await page.context().close();
}

// ---- Scene: on-chain proof in Solana Explorer ----------------------------------------------------
async function proof() {
  const sig = fs.readFileSync(path.join(CACHE, "last-proof.txt"), "utf8").trim();
  if (!sig) throw new Error("No proof signature recorded — run the scanner scene first.");
  const page = await newPage();
  await page.goto(`https://explorer.solana.com/tx/${sig}?cluster=devnet`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => /Success/.test(document.body.innerText) && /ALPHAPULSE_WATCHLIST/.test(document.body.innerText), null, { timeout: 90_000 });
  await page.mouse.move(1700, 900);
  await sleep(1200);
  const rec = new Recorder(page, path.join(CACHE, "frames-proof"));
  await rec.start();
  await rec.at(0.6);
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll("tr")];
    const status = rows.find((r) => /^Status/.test(r.textContent ?? ""));
    if (status) window.__studio.highlight(status);
  });
  await rec.at(2.2);
  await page.evaluate(() => {
    window.__studio.clearHighlights();
    const memo = [...document.querySelectorAll("td, div, pre, span")].filter((el) => /ALPHAPULSE_WATCHLIST/.test(el.textContent ?? "")).sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (memo) {
      memo.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => window.__studio.highlight(memo.closest("tr") ?? memo), 700);
      setTimeout(() => window.__studio.zoom(document.body, memo.closest("tr") ?? memo, 1.55), 1300);
    }
  });
  await rec.at(7.6);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "proof.mp4"), 7.6);
  console.log(`proof clip: ${d.toFixed(2)}s (tx ${sig.slice(0, 10)}…)`);
  await page.context().close();
}

try {
  if (want("screener")) await screener();
  if (want("rwa")) await rwa();
  if (want("scanner")) await scanner();
  if (want("proof")) await proof();
} finally {
  await browser.close();
}
