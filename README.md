# Bill Scanner — Personal Finance & Item Price Tracker

A lightweight, mobile-first PWA hosted on **GitHub Pages** that scans bills and receipts using **Gemini AI** (via your own **Google Apps Script** backend) and stores everything safely in **Google Sheets** (with one-click `.xlsx` Excel export).

- **Zero secrets in GitHub**: Your Gemini API key lives in Google Apps Script Properties; your Apps Script URL and passcode live only in your browser's `localStorage`.
- **Fast Auto-Save**: Snap one or multiple photos (for long receipts) or upload a PDF → Gemini parses header & line items → duplicate check → saved straight to Google Sheets, with instant **Edit** and **Undo** buttons.
- **Price Lookup while shopping**: Search any item across stores and dates to see latest, lowest, average, and highest unit prices per currency.
- **Excel-ready**: 3-tab workbook (`Receipts`, `Items`, `Summary & Price Tracker`) using Excel-compatible formulas (`SUMIFS`, `COUNTIFS`, `MINIFS`, `AVERAGEIFS`, `MAXIFS`) plus one-click `.xlsx` download (both native Google Sheets export and offline local `.xlsx` build).

---

## 1-Time Backend Setup (Google Sheets + Apps Script — ~3 minutes)

1. **Create a new Google Sheet** in your Google Drive (e.g., name it `Finance & Bill Tracker`).
2. In the Sheet, open **Extensions → Apps Script**.
3. Delete any starter code in `Code.gs` and paste the entire contents of [`gas/Code.gs`](gas/Code.gs), then click **Save**.
4. Get a free Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
5. In Apps Script, open **Project Settings** (gear icon on the left) → scroll to **Script Properties** → click **Add script property** and add:
   - `APP_PASSCODE` — any strong secret passphrase you choose
   - `GEMINI_API_KEY` — your Gemini API key from Step 4
   - `GEMINI_MODEL` *(optional)* — defaults to `gemini-2.5-flash`
6. Back in the **Editor** tab, select `setupSpreadsheet` in the function dropdown and click **Run** once (authorize your own Google account when prompted). This creates and formats the `Receipts`, `Items`, and `Summary & Price Tracker` tabs.
7. Click **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** *(required so the static GitHub Pages app can call it; every POST request is gated by your `APP_PASSCODE`)*
   - Click **Deploy** and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

## Connect Your Devices

1. Open your deployed app: `https://pramodredd.github.io/bill-scanner/`
2. Go to the **Settings** tab, paste your **Apps Script Web App URL**, enter your **Passcode**, pick your **Default Currency**, and click **Save & Test Connection**.
3. To pair your phone in 2 seconds: tap **Show Pairing QR / Copy Setup Link** in Settings and scan the QR code from your phone! *(Pairing credentials are encoded in the URL `#setup=` fragment, which is never sent to GitHub servers, and cleared from the address bar immediately after import.)*
4. On your phone browser, tap **Add to Home Screen** to use it like a native app.

---

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```
