import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "AlphaPulse — Solana Long-Tail & RWA Analytics";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const logo = await readFile(join(process.cwd(), "public/icon-512.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: "#09090B",
          backgroundImage:
            "radial-gradient(circle at 78% 20%, rgba(110,73,255,0.35), transparent 45%), linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 40px 40px, 40px 40px",
          color: "#FAFAFA",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <img src={logoSrc} width={84} height={84} alt="" />
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: -1 }}>AlphaPulse</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ display: "flex", flexWrap: "wrap", fontSize: 68, fontWeight: 600, lineHeight: 1.1, letterSpacing: -2, maxWidth: 1000 }}>
            <span style={{ marginRight: 18 }}>Master Solana Long-Tail Tokens with</span>
            <span style={{ backgroundImage: "linear-gradient(135deg, #8B5CF6, #A855F7, #C084FC)", backgroundClip: "text", color: "transparent" }}>
              AlphaPulse + AI
            </span>
          </div>
          <div style={{ fontSize: 28, color: "#A1A1AA" }}>DEX pool risk scoring · RWA monitor · On-chain wallet exposure audit</div>
        </div>

        <div style={{ display: "flex", gap: 14, fontSize: 22, color: "#D4D4D8" }}>
          {["CoinGecko On-Chain API", "Solana Devnet Proofs", "Risk Score 0–100"].map((label) => (
            <div key={label} style={{ display: "flex", padding: "10px 20px", borderRadius: 999, border: "1px solid rgba(255,255,255,0.12)", backgroundColor: "#111114" }}>
              {label}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
