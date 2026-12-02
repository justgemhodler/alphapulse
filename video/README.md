# AlphaPulse demo video

A 2:35 hackathon / ad video built entirely from code. It has an AI voiceover, motion-graphics intro and outro, live screen recordings of the real app, burned-in captions and a synthesized music bed.

**Output:** `video/out/AlphaPulse-demo.mp4` (1080p30, H.264/AAC, −14 LUFS), plus `AlphaPulse-demo-no-music.mp4` and `captions.srt`.

| Time | Scene | Source |
| --- | --- | --- |
| 0:00 | Hook & logo reveal | `scenes/motion.html` (intro) |
| 0:21 | **Chapter 1 — Pool Screener** card | `scenes/motion.html` (chapter) |
| 0:25 | Screener → Inspect TRUMP/USDC → full token page: 7D chart, impact, risk bars, AI | live recording |
| 0:55 | **Chapter 2 — RWA & Tokenized Stocks** card | `scenes/motion.html` (chapter) |
| 1:00 | RWA → Quant full asset page: 30D/1Y charts, AI, then the bridge "every asset opens as a full-page terminal…" | live recording |
| 1:31 | **Chapter 3 — Wallet & On-Chain Proof** card | `scenes/motion.html` (chapter) |
| 1:36 | Wallet Scanner → connect, scan, exposure, AI portfolio, bookmark, real Devnet memo commit | live recording |
| 2:09 | Solana Explorer: "And here's the proof…", the confirmed `ALPHAPULSE_WATCHLIST:<sha256>` memo | live recording |
| 2:17 | Tech stack, noise→pulse, CTA | `scenes/motion.html` (outro) |

**Pacing:** sections change with push-slide transitions. Every visual moment is narrated, and `build.mjs` warns if any pause between voice lines exceeds 1.6s.

## Re-render

```bash
pnpm build && pnpm start -p 3470           # app must be running for the recordings
node video/scripts/voiceover.mjs           # OpenAI TTS (gpt-4o-mini-tts, voice "cedar") + Whisper word timings
node video/scripts/burner.mjs              # Devnet burner wallet for the on-camera commit (needs a little Devnet SOL)
node video/scripts/record.mjs              # screener, rwa, scanner, proof (synced to voiceover words)
OUTRO_URL="your-demo-url · github.com/you/alphapulse" node video/scripts/render-motion.mjs
node video/scripts/build.mjs               # crossfades, holds, voiceover, ducked music, captions → out/
```

- **Script:** edit `script.json`, then rerun `voiceover.mjs` with `FORCE=1`. Set `VO_VOICE=onyx` to change the voice.
- **Demo wallet:** the recording browser gets a Wallet Standard "Demo Wallet" (`scripts/demo-wallet.js`) backed by the burner key. The real wallet-adapter connect → sign → `sendRawTransaction` flow runs on camera. It only exists in the recording browser and never ships with the app.
- **Live data:** values in the recordings are live CoinGecko and on-chain data, so re-recording gives different numbers.
