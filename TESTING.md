# AlphaPulse QA Checklist

Manual test pass for the live app at https://alphapulse.yasinahmed.xyz.

**Tester:**
**Date:**
**Browser / device:**

Tick each box once it passes. If something fails, write what happened under **Issues found**.

## 1. Pool screener (home page)

- [ ] Trending and New pools load with price, 1h/24h change, volume, liquidity and risk score
- [ ] Search finds a pool by token name or symbol
- [ ] Filter tabs switch the list correctly
- [ ] Pagination moves between pages
- [ ] Risk badges show the right colour (green LOW, amber MODERATE, red HIGH)

## 2. Pool detail page

- [ ] Opening a pool shows the 3-column detail view
- [ ] $1K and $10K price impact figures are shown
- [ ] Price chart loads for every period (1H, 6H, 24H, 7D, 30D)
- [ ] The 5-factor risk breakdown adds up to the total score
- [ ] AI analysis loads (or the rule-based engine shows if AI is unavailable)
- [ ] Token social links open correctly

## 3. RWA monitor

- [ ] The RWA table loads with prices, 7-day sparklines and 7d change
- [ ] BTC and SOL benchmark prices are shown
- [ ] Opening an asset shows the detail view, chart periods (24H to 1Y) and analysis

## 4. Wallet scanner

- [ ] Pasting a public Solana address scans its tokens
- [ ] Connecting a wallet scans the connected address
- [ ] Long-tail exposure % and the at-risk value are shown
- [ ] Holdings marked LONG-TAIL match HIGH risk or liquidity under $100K
- [ ] The AI portfolio verdict loads
- [ ] An invalid address shows a clear error

## 5. On-chain watchlist (Solana Devnet)

- [ ] Adding and removing coins from the watchlist works
- [ ] Committing the watchlist opens the wallet to sign a Devnet transaction
- [ ] The Solscan / Solana Explorer link opens the transaction and shows the memo
- [ ] After clearing browser storage and reconnecting the same wallet, the watchlist is restored
- [ ] A different wallet does not restore someone else's watchlist
- [ ] The Watchlist page shows the latest on-chain record and links to its transaction

## 6. General

- [ ] Layout works on a phone screen with no sideways scrolling
- [ ] Navbar links go to the right pages
- [ ] No errors appear in the browser console during normal use
- [ ] Data refreshes on its own without reloading the page

## Issues found

| # | Page | What happened | Severity |
|---|------|---------------|----------|
|   |      |               |          |
