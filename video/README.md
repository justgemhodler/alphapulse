# AlphaPulse demo video

A 2:29 hackathon / ad video built entirely from code. It has an AI voiceover, motion-graphics intro and outro, live screen recordings of the real app, burned-in captions and a synthesized music bed.

**Output:** `video/out/AlphaPulse-demo.mp4` (1080p30, H.264/AAC, −14 LUFS), plus `AlphaPulse-demo-no-music.mp4` and `captions.srt`.

| Time | Scene | Source |
| --- | --- | --- |
| 0:00 | Hook & logo reveal | `scenes/motion.html` (intro) |
| 0:21 | Pool Screener → TRUMP/USDC inspect, 7D chart, impact, risk bars, AI | live recording |
| 0:55 | RWA & Stocks → spread card, sparklines, Quant modal (30D/1Y), AI | live recording |
| 1:22 | Wallet Scanner → connect, scan, exposure, AI portfolio, bookmark, real Devnet memo commit | live recording |
| 1:57 | Solana Explorer → the confirmed `ALPHAPULSE_WATCHLIST:<sha256>` memo | live recording |
| 2:06 | Tech stack, noise→pulse, CTA | `scenes/motion.html` (outro) |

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
