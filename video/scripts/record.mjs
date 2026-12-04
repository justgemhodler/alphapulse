// Records the live app scenes, synced to voiceover word timestamps.
// Usage: node video/scripts/record.mjs [screener|safety|rwa|scanner|proof ...]   (APP_URL defaults to http://localhost:3470)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { Recorder, clickOn, hoverOn, smoothScroll, typeSlow } from "./lib/recorder.mjs";
import { VIDEO_ROOT, voDuration, wordAt } from "./lib/vo.mjs";

const APP = process.env.APP_URL || "http://localhost:3470";
const OFF = 1.0; // voiceover starts 1s into each app scene
export const RESTORE_LEN = Math.ceil((voDuration("restore") + 0.6 + 1.2) * 10) / 10;
export const RWA_BRIDGE_AT = 20.9; // RWA bridge narration start (clip seconds) — keep in sync with build.mjs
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

// ---- detail page helpers -----------------------------------------------------------------------
const aiCardSrc = `() => [...document.querySelectorAll("span")].find((x) => x.textContent === "AI Analysis")?.closest(".rounded-xl")`;
/** Wait (cut) until the full detail page shows its chart and a finished AI analysis. */
async function detailReady(page, rec) {
  await rec.cut(async () => {
    await page.waitForSelector("[data-chart-panel] svg[role='img']", { timeout: 60_000 });
    await page.waitForFunction(`(() => { const c = (${aiCardSrc})(); return c && /confidence|AI analysis unavailable/i.test(c.textContent || ""); })()`, null, { timeout: 120_000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await sleep(400);
  });
}
async function chartReady(page, rec) {
  await rec.cut(async () => {
    await page.waitForFunction(() => !document.querySelector("[data-chart-panel] .skeleton"), null, { timeout: 60_000 });
    await sleep(250);
  });
}

// ---- Scene: Screener ---------------------------------------------------------------------------
/** Screener beat time: start of the nth voiceover word matching `re`, plus `off`; `old` if not found. */
const SW = (re, off, old, nth = 0) => {
  const t = wordAt("screener", re, nth, NaN);
  return Number.isFinite(t) ? t + off : old;
};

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
  await at(rec, SW(/^AlphaPulse/i, 0.0, 1.6, 0));
  await hoverOn(page, kpis.nth(1));
  await at(rec, SW(/^(400|four)/i, -0.1, 2.6, 0));
  await hoverOn(page, kpis.nth(2));
  await studio(page, () => window.__studio.highlight('section[aria-label="Live market KPIs"] > div:nth-child(3)'));
  await at(rec, SW(/^newly/i, 0.0, 4.2, 0));
  await hoverOn(page, kpis.nth(3));
  await at(rec, SW(/^pools/i, 0.1, 5.2, 0));
  await studio(page, () => window.__studio.clearHighlights());

  const chips = page.getByRole("group", { name: "Filter by provider" });
  const chip = (name) => chips.getByRole("button", { name: new RegExp(`^${name}`) });
  await at(rec, SW(/^(Ra|Rae|Ry)/i, -0.4, 5.7, 0));
  await clickOn(page, chip("Raydium"), { steps: 22 }); // "across Raydium"
  await at(rec, SW(/^Orca/i, -0.2, 6.9, 0));
  await clickOn(page, chip("Orca"), { steps: 16 }); // "Orca"
  await at(rec, SW(/^Meteora/i, -0.2, 7.6, 0));
  await clickOn(page, chip("Meteora"), { steps: 16 }); // "Meteora"
  await at(rec, SW(/^Pump/i, -0.1, 8.2, 0));
  await clickOn(page, chip("PumpSwap"), { steps: 16 }); // "PumpSwap"
  await at(rec, SW(/^more/i, 0.1, 9.2, 0));
  await clickOn(page, chips.getByRole("button", { name: "All", exact: true }), { steps: 16 }); // "and more"

  await at(rec, SW(/^glance/i, -0.1, 10.2, 0));
  await smoothScroll(page, { top: 330, duration: 1100 });
  const row = page.locator("#screener tbody tr").nth(2);
  await at(rec, SW(/^price/i, -0.1, 11.4, 0));
  await hoverOn(page, row.locator("td").nth(1));
  await at(rec, SW(/^volume/i, -0.2, 12.8, 0));
  await hoverOn(page, row.locator("td").nth(4));
  await at(rec, SW(/^liquidity/i, -0.1, 13.8, 0));
  await hoverOn(page, row.locator("td").nth(5));
  await at(rec, SW(/^deterministic/i, 0.3, 15.6, 0));
  await hoverOn(page, row.locator("td").nth(6));
  await studio(page, () => {
    document.querySelectorAll("#screener tbody tr").forEach((tr, i) => i < 6 && window.__studio.highlight(tr.querySelectorAll("td")[6]?.firstElementChild));
  });

  await at(rec, SW(/^score/i, -0.1, 17.0, 0));
  await studio(page, () => window.__studio.clearHighlights());
  await smoothScroll(page, { top: 90, duration: 700 });
  await clickOn(page, page.locator('input[aria-label="Search pools"]'), { steps: 22 });
  await typeSlow(page, "TRUMP", 110);
  await sleep(400);
  const trumpRow = page.locator("#screener tbody tr").filter({ hasText: "METEORA" }).filter({ hasText: "USDC" }).filter({ hasText: "TRUMP" }).first();
  await at(rec, SW(/^like/i, -0.3, 19.6, 0));
  await clickOn(page, trumpRow.getByRole("link", { name: "Inspect" }), { steps: 30 });
  await detailReady(page, rec);

  await at(rec, SW(/^Meteora/i, -0.1, 21.3, 1));
  await clickOn(page, page.locator("[data-chart-panel]").getByRole("tab", { name: "7D" }), { steps: 22 });
  await chartReady(page, rec);

  await at(rec, SW(/^reveals/i, -0.1, 22.3, 0));
  await smoothScroll(page, { top: 300, duration: 900 });
  await studio(page, () => {
    const card = document.querySelector("[data-risk-breakdown]")?.closest("section");
    window.__studio.highlight(document.querySelector("[data-risk-callouts]"));
    window.__studio.zoom("main", card, 1.12);
  });
  await hoverOn(page, page.locator("[data-risk-callouts]"));
  await at(rec, SW(/^factor/i, -0.4, 25.6, 0));
  await studio(page, () => {
    window.__studio.clearHighlights();
    window.__studio.highlight(document.querySelector("[data-risk-breakdown]"));
  });
  await hoverOn(page, page.locator("[data-risk-breakdown]"));
  await at(rec, SW(/^instant/i, -0.5, 27.3, 0));
  await studio(page, () => {
    window.__studio.clearHighlights();
    window.__studio.zoom("main", null, 1);
  });
  await sleep(600);
  await page.evaluate(`window.__studio.highlight((${aiCardSrc})())`);
  await hoverOn(page, page.locator("text=AI Analysis").first());
  await at(rec, voDuration("screener") + 2.2);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "screener.mp4"), voDuration("screener") + OFF + 1.5);
  console.log(`screener clip: ${d.toFixed(2)}s`);
  await page.context().close();
}

// ---- Scene: Safety (live slippage + contract safety on the TRUMP/USDC pool page) -------------------
async function safety() {
  const page = await newPage();
  const rec = new Recorder(page, path.join(CACHE, "frames-safety"));
  await page.goto(`${APP}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelectorAll("#screener tbody tr").length > 10, null, { timeout: 60_000 });
  const href = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#screener tbody tr")];
    const row = rows.find((r) => /TRUMP/.test(r.textContent) && /USDC/.test(r.textContent) && /Meteora/i.test(r.textContent)) ?? rows.find((r) => /TRUMP/.test(r.textContent));
    return row?.querySelector('a[href^="/token/"]')?.getAttribute("href") ?? null;
  });
  if (!href) throw new Error("safety: TRUMP pool not found in the screener");
  await page.goto(`${APP}${href}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-chart-panel] svg[role='img']", { timeout: 60_000 });
  await page.waitForFunction(`(() => { const c = (${aiCardSrc})(); return c && /confidence|AI analysis unavailable/i.test(c.textContent || ""); })()`, null, { timeout: 120_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await noSkeleton(page, "[data-slippage]");
  await page.waitForSelector("[data-contract-checks]", { timeout: 60_000 });
  await sleep(300);

  const yOf = (sel, pad) => page.evaluate(([s, p]) => {
    const el = document.querySelector(s)?.closest("section");
    return el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY - p) : 0;
  }, [sel, pad]);
  const w = (re) => wordAt("safety", re, 0, 0);

  await rec.start();
  await at(rec, 0.1);
  await smoothScroll(page, { top: await yOf("[data-slippage]", 140), duration: 1400 });
  await at(rec, w(/^Estimated/i));
  await studio(page, () => window.__studio.highlight(document.querySelector("[data-slippage]")?.closest("section")));
  await hoverOn(page, page.locator("[data-slippage] tbody tr").first());
  await at(rec, w(/^Jupiter/i));
  await hoverOn(page, page.locator("[data-slippage] tbody tr").last());
  await at(rec, w(/^Contract/i) - 0.3);
  await studio(page, () => window.__studio.clearHighlights());
  await smoothScroll(page, { top: await yOf("[data-contract-checks]", 120), duration: 1100 });
  await studio(page, () => window.__studio.highlight(document.querySelector("[data-contract-checks]")?.closest("section")));
  await hoverOn(page, page.locator("[data-contract-checks] li").first());
  await at(rec, w(/^freeze/i));
  await hoverOn(page, page.locator("[data-contract-checks] li").nth(1));
  await at(rec, voDuration("safety") + 0.6);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "safety.mp4"), voDuration("safety") + OFF + 1.0);
  console.log(`safety clip: ${d.toFixed(2)}s`);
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
  await clickOn(page, rows.filter({ hasText: "Quant" }).first().getByRole("link"), { steps: 26 });
  await detailReady(page, rec);

  await at(rec, 17.3);
  await clickOn(page, page.locator("[data-chart-panel]").getByRole("tab", { name: "30D" }), { steps: 20 });
  await chartReady(page, rec);
  await at(rec, 18.5);
  await clickOn(page, page.locator("[data-chart-panel]").getByRole("tab", { name: "1Y" }), { steps: 16 });
  await chartReady(page, rec);
  // Sweep the crosshair across the chart for the hover tooltip.
  const chartBox = await page.locator("[data-chart-panel] svg[role='img']").boundingBox();
  if (chartBox) {
    await page.mouse.move(chartBox.x + chartBox.width * 0.25, chartBox.y + chartBox.height * 0.5, { steps: 14 });
    await page.mouse.move(chartBox.x + chartBox.width * 0.85, chartBox.y + chartBox.height * 0.5, { steps: 40 });
  }
  await at(rec, 18.6 + 0.6);
  await page.evaluate(`window.__studio.highlight((${aiCardSrc})())`);
  await hoverOn(page, page.locator("text=AI Analysis").first());

  // Bridge narration ("Every asset opens as a full-page terminal…") starts at clip t = RWA_BRIDGE_AT.
  const B = RWA_BRIDGE_AT - OFF; // convert to at()'s voiceover clock
  await at(rec, B + 0.2);
  await studio(page, () => window.__studio.clearHighlights());
  await page.mouse.move(960, 620, { steps: 24 });
  await at(rec, B + 3.9); // "price charts from 24 hours to one year"
  await studio(page, () => window.__studio.highlight("[data-chart-panel]"));
  await clickOn(page, page.locator("[data-chart-panel]").getByRole("tab", { name: "24H" }), { steps: 18 });
  await chartReady(page, rec);
  await at(rec, B + 5.3);
  await clickOn(page, page.locator("[data-chart-panel]").getByRole("tab", { name: "1Y" }), { steps: 14 });
  await chartReady(page, rec);
  await at(rec, B + 6.2); // "key market stats"
  await studio(page, () => {
    window.__studio.clearHighlights();
    const stats = [...document.querySelectorAll("h2")].find((h) => h.textContent === "Market Stats")?.closest("section");
    window.__studio.highlight(stats);
  });
  await hoverOn(page, page.locator("h2", { hasText: "Market Stats" }));
  await at(rec, B + 7.6); // "a complete AI risk verdict"
  await studio(page, () => window.__studio.clearHighlights());
  await page.evaluate(() => {
    const verdict = [...document.querySelectorAll("div")].find((d) => d.className.includes("rounded-lg") && d.textContent?.trim().startsWith("Verdict:"));
    if (verdict) {
      const y = verdict.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.55;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      setTimeout(() => window.__studio.highlight(verdict), 500);
    }
  });
  await page.mouse.move(1500, 900, { steps: 20 });
  await at(rec, B + 10.0);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "rwa.mp4"), RWA_BRIDGE_AT + voDuration("rwa_bridge") + 0.8);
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
  const memoBox = () => [...document.querySelectorAll(".stat-label")].find((x) => /SHA-256 Memo|Memo payload/.test(x.textContent ?? ""))?.closest(".rounded-lg");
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
    await page
      .waitForFunction(() => [...document.querySelectorAll('[role="status"]')].some((el) => /saved on Solana Devnet|committed on Devnet|committed on Solana Devnet|Request was rejected|Not enough|Couldn't|failed/i.test(el.textContent ?? "")), null, { timeout: 90_000 })
      .catch(async (e) => {
        await page.screenshot({ path: path.join(CACHE, "scanner-fail.png") });
        console.log("  statuses:", await page.$$eval('[role="status"]', (els) => els.map((x) => x.textContent)));
        throw e;
      });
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
  await page.waitForFunction(() => /Success/.test(document.body.innerText) && /ALPHAPULSE_(WL_V1|WATCHLIST)/.test(document.body.innerText), null, { timeout: 90_000 });
  await page.mouse.move(1700, 900);
  await sleep(1200);
  const rec = new Recorder(page, path.join(CACHE, "frames-proof"));
  await rec.start();
  await rec.at(2.0); // "confirmed on Solana Devnet"
  await page.evaluate(() => {
    const rows = [...document.querySelectorAll("tr")];
    const status = rows.find((r) => /^Status/.test(r.textContent ?? ""));
    if (status) window.__studio.highlight(status);
  });
  await rec.at(3.5); // "with the watchlist hash stored on-chain"
  await page.evaluate(() => {
    window.__studio.clearHighlights();
    const memo = [...document.querySelectorAll("td, div, pre, span")].filter((el) => /ALPHAPULSE_(WL_V1|WATCHLIST)/.test(el.textContent ?? "")).sort((a, b) => a.textContent.length - b.textContent.length)[0];
    if (memo) {
      memo.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => window.__studio.highlight(memo.closest("tr") ?? memo), 700);
      setTimeout(() => window.__studio.zoom(document.body, memo.closest("tr") ?? memo, 1.55), 1300);
    }
  });
  await rec.at(9.4);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "proof.mp4"), 9.4);
  console.log(`proof clip: ${d.toFixed(2)}s (tx ${sig.slice(0, 10)}…)`);
  await page.context().close();
}

// ---- Scene: restore from Devnet in a brand-new browser -----------------------------------------
async function restore() {
  const page = await newPage(); // fresh context: no cookies, no localStorage
  await page.goto(`${APP}/watchlist`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".wallet-adapter-button-trigger", { timeout: 30_000 });
  await page.mouse.move(1300, 600);
  await sleep(1200);
  const rec = new Recorder(page, path.join(CACHE, "frames-restore"));
  await rec.start();
  // VO: "Switch browsers or clear your cache…" (empty watchlist on screen)
  await rec.at(3.1); // "…connect the same wallet"
  await clickOn(page, page.locator(".wallet-adapter-button-trigger").first(), { steps: 26 });
  await page.waitForSelector(".wallet-adapter-modal-list", { timeout: 10_000 });
  await clickOn(page, page.locator(".wallet-adapter-modal-list li", { hasText: "Demo Wallet" }), { steps: 20 });
  await rec.cut(async () => {
    await page.getByText(/Restored from Devnet/).first().waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => document.querySelectorAll("table.data-table tbody tr").length > 0, null, { timeout: 30_000 });
    await sleep(1500); // live prices settle
  });
  await rec.at(5.6); // "…restores your watchlist straight from Solana Devnet"
  await page.evaluate(() => {
    const rec = document.getElementById("onchain-title")?.closest("section");
    window.__studio.highlight(rec);
  });
  await hoverOn(page, page.locator("#onchain-title"));
  await rec.at(7.5);
  await page.evaluate(() => {
    window.__studio.clearHighlights();
    window.__studio.highlight(document.querySelector("table.data-table"));
    window.__studio.highlight([...document.querySelectorAll("a")].find((a) => /^Watchlist/.test(a.getAttribute("aria-label") || "")));
  });
  await page.mouse.move(700, 450, { steps: 24 });
  await rec.at(RESTORE_LEN);
  await rec.stop();
  const d = rec.encode(path.join(CLIPS, "restore.mp4"), RESTORE_LEN);
  console.log(`restore clip: ${d.toFixed(2)}s`);
  await page.context().close();
}

try {
  if (want("screener")) await screener();
  if (want("safety")) await safety();
  if (want("rwa")) await rwa();
  if (want("scanner")) await scanner();
  if (want("proof")) await proof();
  if (want("restore")) await restore();
} finally {
  await browser.close();
}
