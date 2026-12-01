import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { WalletContextProvider } from "@/components/WalletContextProvider";
import { WatchlistProvider } from "@/components/WatchlistProvider";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });
const aeonik = localFont({
  src: [
    { path: "../../public/fonts/AeonikPro-Regular.woff2", weight: "400" },
    { path: "../../public/fonts/AeonikPro-Medium.woff2", weight: "500" },
    { path: "../../public/fonts/AeonikPro-Bold.woff2", weight: "700" },
  ],
  variable: "--font-aeonik",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  applicationName: "AlphaPulse",
  title: "AlphaPulse — Solana Long-Tail & RWA Analytics",
  description:
    "Real-time Solana DEX pool risk scoring, tokenized stocks & RWA tracking, and on-chain wallet exposure auditing. Powered by the CoinGecko On-Chain API.",
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable} ${aeonik.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <WalletContextProvider>
          <WatchlistProvider>
            <Navbar />
            <main className="flex-1 w-full">{children}</main>
            <Footer />
          </WatchlistProvider>
        </WalletContextProvider>
      </body>
    </html>
  );
}
