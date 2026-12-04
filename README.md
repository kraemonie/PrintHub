# PrintHub

PrintHub is an online ordering website for a print shop. Customers upload
their files on their phone or laptop, choose print settings, and get an order
code to show at the counter. They can then follow the order on a live board
until it is ready. Shop staff manage the orders in a private admin page, print
the customer QR poster, and set up storage and the payment QR.

**Live link:** https://printhub-portal.vercel.app/

**Admin link (staff sign-in):** https://printhub-portal.vercel.app/admin.html

**Order board (public):** https://printhub-portal.vercel.app/board.html

## Problem

Print shops often take orders by chat, email, or at the counter. Files get lost,
page counts are guessed, and customers have to explain their settings again in
person. PrintHub lets a customer send files and print settings ahead of time,
and gives staff one queue with the totals already worked out.

## Sustainable Development Goal

**SDG 9: Industry, Innovation and Infrastructure**, target 9.c (increase access
to information and communications technology). PrintHub brings a neighbourhood
print shop's ordering online, so customers can order without a visit or a call.

## Launch video

A 21-second video of the whole flow: upload, settings, the order code, and the
order board moving from Printing to Ready. All order codes and file names in the
video are sample data. The clip plays on its own and loops.

![PrintHub launch video](docs/brag.gif)

Sound and full quality: [docs/brag.mp4](docs/brag.mp4)

## Screenshots

<p align="center">
  <img src="docs/screenshots/customer-mobile.png" alt="Customer ordering page on a phone" width="300">
  &nbsp;&nbsp;
  <img src="docs/screenshots/board-mobile.png" alt="Order board on a phone" width="300">
</p>

<p align="center"><em>Customer page and order board on a phone</em></p>

**Customer page (desktop)**

![Customer ordering page on a desktop](docs/screenshots/customer-desktop.png)

**Order board (desktop)**

![Order board on a desktop](docs/screenshots/board-desktop.png)

**Staff Orders page (demo orders with made-up names and files)**

![Admin Orders page with demo orders](docs/screenshots/admin-orders.png)

**Staff Prices tab**

![Admin Prices tab with the rate for each print type](docs/screenshots/admin-prices.png)

The board screenshots show the empty state, before any order is printing.

## User guide

- **Customers:** follow the steps under "How the customer order works", then
  show the order code at the counter. Use the order board to follow progress,
  or allow notifications to be told when the order is ready.
- **Staff:** sign in on the [admin page](https://printhub-portal.vercel.app/admin.html),
  check new orders, open or print each file, mark payments, and update status.
  Setting an order to **Printing** or **Done** also updates the public board.
  The QR Code view prints the customer poster. Prices sets the rates, and
  Settings picks the colour theme, connects Google Drive, and uploads the
  payment QR.

## Links

- Live customer page: https://printhub-portal.vercel.app/
- Order board: https://printhub-portal.vercel.app/board.html
- Admin page: https://printhub-portal.vercel.app/admin.html
- Privacy notice: https://printhub-portal.vercel.app/privacy.html
- Deployment and operations: [SETUP.md](SETUP.md)
- Source code: https://github.com/kraemonie/PrintHub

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
   counter or QR Ph (only when the shop has set up its QR), and confirms the
   order. Files upload. A pop-up then shows "Order sent!" with the order code
   (format `PR-XXXX`). Pressing OK closes the pop-up and shows the order screen.
4. **Follow the order.** The confirmation card has a link to the order board.
   A refresh keeps the order code on screen. When the order is ready, the page
   shows that it is ready, plays a short sound, and flashes the tab title. If
   the customer allows notifications, they get one too. Alerts only reach a
   customer while the site is open in a browser.

Customers do not need a Google or PrintHub account. While a file is uploading,
the page warns before a refresh, so the upload is not lost by accident.

## The order board

The board is a public screen for the counter or a phone. It has two columns:

- **Printing:** orders that are being printed.
- **Ready for pickup:** orders that are done and waiting at the counter.

It shows only the order code and status. Customer names, contact details, and
file names are never on the board. New orders (not yet printing) and picked-up
orders are left off. Anyone who sees a code on the board could try to collect
that order, so staff should still check the order number and payment at the
counter.

## How staff use the admin page

Staff sign in with a Firebase account. The admin has three views:

- **Orders:** new orders appear live with a sound alert. Staff can search by
  code or name, filter by status (New, Printing, Done, Picked), open or print a
  file, mark a payment as paid, change status, or delete an order. Changing the
  status to Printing, Done, or Picked updates the board. Deleting an order also
  deletes its uploaded files and removes it from the board.
- **QR Code:** a printable customer poster with a QR code that links to the
  customer page.
- **Prices:** sets the rate per printed page for each print type, for short and
  long paper. Pressing Save opens a "Save changes?" box that lists each change.
  Staff re-enter their admin password, and nothing is saved until Confirm. New
  orders use the new rates.
- **Settings:**
  - **Colour theme:** picks one of eight colours (green, ocean, terracotta, slate,
    red, pink, yellow, white). The customer pages, the board and the tab icon
    use the saved theme. Clicking a swatch only previews it on the admin page
    until Save theme is pressed.
  - **Google Drive:** connects any Google account for file storage. Disconnect
    Drive removes the saved connection; uploads stop until it is connected again.
  - **Payment QR:** uploads the QR Ph image customers see at checkout. Remove QR
    deletes it, so customers can only pay cash until a new one is uploaded.

## What is stored, and where

- **Google Drive** (the account connected in Settings) holds customer files and the payment QR.
  Customer files stay available for 10 days. A daily cleanup then deletes them,
  but order records remain until staff delete them.
- **Firebase Firestore** holds orders and payment settings. Only signed-in staff
  can read orders. The `board` collection holds only an order code and its
  status, and anyone can read it.
- **Vercel** serves the pages and runs the small API in `api/`. The API handles
  Drive, payment QR uploads, deletion, and the daily cleanup. Secrets and the
  Firebase web settings live in Vercel environment variables, not in this repo.

The public privacy notice is at [privacy.html](privacy.html).

## Project layout

| Path | What it does |
| --- | --- |
| `index.html` | Customer ordering page and order tracking |
| `board.html` | Public order board (printing and ready for pickup) |
| `admin.html` | Staff console (orders, QR poster, settings) |
| `privacy.html` | Privacy notice |
| `ui.css` | Shared styles for every page, including phone layout |
| `config.js` | Loads the Firebase web settings from `/api/public-config` |
| `pricing.mjs` | Rates and totals |
| `page-count.mjs` | Local page counting for PDFs and slides |
| `storage.mjs` | Chunked upload and download through the API |
| `firestore.rules` | Who can read and write orders and the board |
| `api/` | Vercel functions: Drive, payment QR, delete, cleanup, public config |
| `lib/` | Drive and payment helpers used by the API |
| `tests/` | Automated tests |
| `docs/screenshots/` | Screenshots shown in this README |

## Run the checks

Use Node.js 22 or newer:

```sh
node --test --experimental-test-isolation=none tests/*.test.cjs
```

The tests cover encryption, private file access, chunked upload and recovery,
download checks, receipt-protected deletion, payment QR safety, and expiry.

## Change the site

- Rates per printed page are changed by staff in the admin **Prices** tab. They
  are saved in Firestore (`settings/prices`). If that document is missing, the
  built-in rates in `pricing.mjs` are used.
- Type and the default green are set in the `:root` block at the top of `ui.css`.
  The colour themes are the `html[data-theme=...]` blocks below it. Their names
  are listed in `theme.mjs` and in `firestore.rules`. Adding a theme means
  changing all three, then publishing the rules.
- Access rules are in `firestore.rules`. Publish them after any change.
- Deployment changes, environment variables, and Google Drive setup are in
  [SETUP.md](SETUP.md).

Commit completed changes before publishing updates.
