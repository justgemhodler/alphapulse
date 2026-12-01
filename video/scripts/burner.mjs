// Creates (once) a burner Devnet keypair for the demo wallet and tops it up via airdrop.
// The demo wallet is injected into the recording browser as a Wallet Standard wallet named "Demo Wallet".
import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";

const file = path.resolve(import.meta.dirname, "..", ".cache", "burner.json");
let kp;
if (fs.existsSync(file)) {
  kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")).secretKey));
} else {
  kp = Keypair.generate();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ publicKey: kp.publicKey.toBase58(), secretKey: Array.from(kp.secretKey) }));
}
console.log("burner:", kp.publicKey.toBase58());

const rpcs = ["https://api.devnet.solana.com"];
for (const url of rpcs) {
  const conn = new Connection(url, "confirmed");
  const bal = await conn.getBalance(kp.publicKey);
  console.log(`balance (${url}):`, bal / LAMPORTS_PER_SOL, "SOL");
  if (bal >= 0.05 * LAMPORTS_PER_SOL) process.exit(0);
  try {
    const sig = await conn.requestAirdrop(kp.publicKey, 1 * LAMPORTS_PER_SOL);
    const bh = await conn.getLatestBlockhash();
    await conn.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    console.log("airdrop ok:", sig, "→", (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL, "SOL");
    process.exit(0);
  } catch (e) {
    console.log("airdrop failed:", e.message?.slice(0, 200));
  }
}
process.exit(2);
