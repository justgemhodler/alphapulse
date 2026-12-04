# AlphaPulse demo video

A 2:58 hackathon / ad video built entirely from code. It has an AI voiceover, motion-graphics intro and outro, live screen recordings of the real app, burned-in captions and a synthesized music bed.

**Output:** `video/out/AlphaPulse-demo.mp4` (1080p30, H.264/AAC, −14 LUFS), plus `AlphaPulse-demo-no-music.mp4` and `captions.srt`.

| Time | Scene | Source |
| --- | --- | --- |
| 0:00 | Hook & logo reveal | `scenes/motion.html` (intro) |
| 0:21 | **Chapter 1 — Pool Screener** card | `scenes/motion.html` (chapter) |
| 0:25 | Screener: provider chips (Raydium → Orca → Meteora → PumpSwap) as they're named, then Inspect TRUMP/USDC → full token page with 7D chart, impact, risk bars and AI | live recording |
| 0:55 | Pool page deep-dive: Slippage (estimate vs live Jupiter route) and Contract Safety panels, highlighted as they're named | live recording |
| 1:08 | **Chapter 2 — RWA & Tokenized Stocks** card | `scenes/motion.html` (chapter) |
| 1:00 | RWA → Quant full asset page: 30D/1Y charts, AI, then the bridge "every asset opens as a full-page terminal…" | live recording |
| 1:31 | **Chapter 3 — Wallet & On-Chain Proof** card | `scenes/motion.html` (chapter) |
| 1:36 | Wallet Scanner: connect (auto-restore), scan, exposure, AI portfolio, bookmark, commit the readable `ALPHAPULSE_WL_V1` memo on Devnet | live recording |
| 2:09 | Solana Explorer: "And here's the proof…", the confirmed V1 memo with wallet and coins | live recording |
| 2:18 | Fresh browser with empty storage → connect wallet → watchlist **restored from Devnet** | live recording |
| 2:27 | Tech stack, noise→pulse, CTA | `scenes/motion.html` (outro) |

**Pacing:** sections change with push-slide transitions. Every visual moment is narrated, and `build.mjs` warns if any pause between voice lines exceeds 1.6s.

## Re-render

```bash
pnpm build && pnpm start -p 3470           # app must be running for the recordings
node video/scripts/voiceover.mjs           # OpenAI TTS (gpt-4o-mini-tts, voice "cedar") + Whisper word timings
node video/scripts/burner.mjs              # Devnet burner wallet for the on-camera commit (needs a little Devnet SOL)
pnpm dlx tsx video/scripts/prep-watchlist.mts  # reset the demo wallet's on-chain watchlist to 1 coin (keeps the memo under the size limit)
node video/scripts/record.mjs              # screener, safety, rwa, scanner, proof (synced to voiceover words)
OUTRO_URL="your-demo-url · github.com/you/alphapulse" node video/scripts/render-motion.mjs
node video/scripts/build.mjs               # crossfades, holds, voiceover, ducked music, captions → out/
```

- **Script:** edit `script.json`, then rerun `voiceover.mjs` with `FORCE=1`. Set `VO_VOICE=onyx` to change the voice.
- **Demo wallet:** the recording browser gets a Wallet Standard "Demo Wallet" (`scripts/demo-wallet.js`) backed by the burner key. The real wallet-adapter connect → sign → `sendRawTransaction` flow runs on camera. It only exists in the recording browser and never ships with the app.
- **Live data:** values in the recordings are live CoinGecko and on-chain data, so re-recording gives different numbers.
