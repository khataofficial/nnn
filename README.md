# My Khata

Khata book for shops: customer udhaar, stock, profit, finance, expenses, and **Shares**
(buy and sell shares of stores). Works offline on the phone and syncs to Supabase.

## Pages (all use the same login)

| File | Who | What |
|---|---|---|
| `index.html` | Store owner | Full Khata app: Accounts, Inventory, Profit, Finance, Expense, **Share**. Subscription with JazzCash / EasyPaisa transaction ID. |
| `customer.html` | Customers and holders | Products, Stores, **Share** (buy, sell, holdings, requests). Settings: colour, light / dark / auto, payment details. |
| `admin.html` | Admin (same login, `is_admin` = true) | Pending payments (approve / reject), all payments, find a user and set a plan. |

## Setup (once)

1. Supabase > SQL Editor > paste **`sql/khata-full-setup.sql`** > RUN. One file, safe to run again.
2. In that file, the last block makes the account with username `pk001` an admin. Change `'pk001'`
   to your own login username if different.
3. `config.js` has your Supabase URL and publishable key.
4. Host the folder over HTTPS (Netlify, GitHub Pages, Vercel or your own server).

## Shares: how it works

- Every store has **1000 shares**. The owner starts with all 1000, for sale.
- **Rate per share = store value / 1000**, computed on the server from the value the owner publishes.
- **Buy:** tap a store, enter the number of shares, pick the holder (the owner or any shareholder who
  has shares for sale), then pay that holder by JazzCash or EasyPaisa and enter the transaction ID.
  The holder gets the request.
- **Approve:** the holder checks that the money has arrived and taps **Approve**. Only then do the shares
  move. Reject or cancel leaves everything unchanged.
- **Sell:** tap **Sell**, pick a store, and set how many of your shares are for sale (0 stops selling).
  You need payment details saved first (Settings on the customer page).
- The **store owner can invest** too: buy shares of other stores, or put owner shares up for sale.
- Totals on the Share tab: total value, total shares and holdings. Cash is recorded in both ledgers
  (buyer pays, holder receives) once each.

## Payments

- Plan subscription: owner pays JazzCash or EasyPaisa, enters the transaction ID, admin approves on
  `admin.html`. Monthly Rs 79, yearly Rs 249 (set in the SQL).
- Share payments go directly from buyer to holder. The app records the transaction ID and the holder approves.

## Files

- `index.html`, `script.js`, `cloud.js`, `owner.js`: the owner app (`script.js` is the original minified app)
- `khata-share.js`: the Share section (used by `index.html` and `customer.html`)
- `billing.js`: transaction-ID form on the Subscription screen
- `customer.html`, `admin.html`, `portal.js`, `portal.css`: portal pages
- `khata-ui.css`: the shared Khata look
- `service-worker.js`, `manifest.json`, `icon*.png`, `icon.svg`: installable app and offline cache
- `sql/khata-full-setup.sql`: the whole database

`train.jsonl`, `eval.jsonl`, `train_colab.py`, `generate_dataset.py`, `tools_*.json` are not used by the website.

After changing files, bump `CACHE` in `service-worker.js` so phones fetch the new version.
