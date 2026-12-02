// Resets the demo wallet's latest on-chain watchlist to a single coin before recording.
// Usage: pnpm dlx tsx video/scripts/prep-watchlist.mts
import fs from "node:fs";
import path from "node:path";
import { Connection, Keypair, Transaction } from "@solana/web3.js";
import { buildWatchlistMemoV1, sendMemoTransaction } from "../../src/lib/solana";

const b = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", ".cache", "burner.json"), "utf8"));
const kp = Keypair.fromSecretKey(Uint8Array.from(b.secretKey));
const conn = new Connection("https://api.devnet.solana.com", "confirmed");
const coins = [{ symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", label: "Jupiter" }];
const { memo } = await buildWatchlistMemoV1(kp.publicKey.toBase58(), coins, Math.floor(Date.now() / 1000));
const sig = await sendMemoTransaction(conn, { publicKey: kp.publicKey, signTransaction: async (tx: Transaction) => (tx.partialSign(kp), tx), sendTransaction: async () => "" }, memo);
console.log("reset demo watchlist → 1 coin:", sig.slice(0, 16), "| balance:", (await conn.getBalance(kp.publicKey)) / 1e9, "SOL");
