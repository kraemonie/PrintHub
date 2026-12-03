# PrintHub

PrintHub is an online ordering website for a print shop. Customers upload
their files on their phone or laptop, choose print settings, and get an order
code to show at the counter. Shop staff manage those orders in a private admin
page, print the customer QR poster, and set up storage and the payment QR.

**Live link:** https://printhub-portal.vercel.app/

**Admin link (staff sign-in):** https://printhub-portal.vercel.app/admin.html

## Problem

Print shops often take orders by chat, email, or at the counter. Files get lost,
page counts are guessed, and customers have to explain their settings again in
person. PrintHub lets a customer send files and print settings ahead of time,
and gives staff one queue with the totals already worked out.

## Sustainable Development Goal

**SDG 9: Industry, Innovation and Infrastructure**, target 9.c (increase access
to information and communications technology). PrintHub brings a neighbourhood
print shop's ordering online, so customers can order without a visit or a call.

## Screenshots

Screenshots of the customer page, the order summary, and the staff Orders view
will be added once the site is live on the final domain.

## User guide

- **Customers:** follow the three steps below, then show the order code at the
  counter.
- **Staff:** sign in on the [admin page](https://printhub-portal.vercel.app/admin.html),
  check new orders, open or print each file, mark payments, and update status.
  The QR Code view prints the customer poster. Settings connects Google Drive
  and uploads the payment QR.

## Links

- Live customer page: https://printhub-portal.vercel.app/
- Admin page: https://printhub-portal.vercel.app/admin.html
- Privacy notice: https://printhub-portal.vercel.app/privacy.html
- Deployment and operations: [SETUP.md](SETUP.md)
- Source code: this repository

## How the customer order works

1. **Files.** The customer chooses one or more files (PDF, Word, PowerPoint,
   Excel, CSV, text, RTF, OpenDocument, or common images). Each file can be up
   to 25 MB, and an order can hold up to 20 files. The page counts pages in the
   browser: PDFs and PowerPoint slides are counted automatically, and other
   formats ask for a manual count.
2. **Settings.** For each file the customer picks the paper size, print colour,
   print type, paper, and one- or two-sided printing, then sets the number of
   copies and optional page ranges. The page shows a running estimate in pesos.
3. **Check and send.** The customer reviews the totals, chooses cash at the
   counter or QR Ph, and confirms the order. The files upload, and the page
   shows the order code (format `PR-XXXX`).

Customer uploads do not need a Google or PrintHub account.

## How staff use the admin page

Staff sign in with a Firebase account. The admin has three views:

- **Orders:** new orders appear live with a sound alert. Staff can search by
  code or name, filter by status (New, Printing, Done, Picked), open or print a
  file, mark a payment as paid, change status, or delete an order. Deleting an
  order also deletes its uploaded files.
- **QR Code:** a printable customer poster with a QR code that links to the
  customer page.
- **Settings:** connects the shop's Google Drive account and uploads the QR Ph
  image customers see at checkout.

## What is stored, and where

- **Google Drive** (the shop account) holds customer files and the payment QR.
  Customer files stay available for 10 days. A daily cleanup then deletes them,
  but order records remain until staff delete them.
- **Firebase Firestore** holds orders and payment settings. Only signed-in staff
  can read orders.
- **Vercel** serves the pages and runs the small API in `api/`. The API handles
  Drive, payment QR uploads, deletion, and the daily cleanup. Secrets and the
  Firebase web settings live in Vercel environment variables, not in this repo.

The public privacy notice is at [privacy.html](privacy.html).

## Project layout

| Path | What it does |
| --- | --- |
| `index.html` | Customer ordering page |
| `admin.html` | Staff console (orders, QR poster, settings) |
| `privacy.html` | Privacy notice |
| `ui.css` | Shared styles for every page |
| `config.js` | Loads the Firebase web settings from `/api/public-config` |
| `pricing.mjs` | Rates and totals |
| `page-count.mjs` | Local page counting for PDFs and slides |
| `storage.mjs` | Chunked upload and download through the API |
| `api/` | Vercel functions: Drive, payment QR, delete, cleanup, public config |
| `lib/` | Drive and payment helpers used by the API |
| `tests/` | Automated tests |

## Run the checks

Use Node.js 22 or newer:

```sh
node --test --experimental-test-isolation=none tests/*.test.cjs
```

The tests cover encryption, private file access, chunked upload and recovery,
download checks, receipt-protected deletion, payment QR safety, and expiry.

## Change the site

- Rates are in `pricing.mjs`. The rate card shown to customers is in
  `index.html`, so update both.
- Colours and type are set in the `:root` block at the top of `ui.css`.
- Deployment changes, environment variables, and Google Drive setup are in
  [SETUP.md](SETUP.md).

Commit completed changes before publishing updates.
