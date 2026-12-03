# Operations and deployment

## Website
Customer page: https://printhub-portal.vercel.app/
Admin page: https://printhub-portal.vercel.app/admin.html

The admin has three views: Orders, QR Code (customer poster), and Settings
(Google Drive connection and payment QR). Firebase admin login is separate
from the shop Google account. Customer uploads do not require Google sign-in.

## Required services
- Vercel hosts the static pages and Node.js functions in api/. GitHub main
  deployments use vercel.json, including the daily cleanup schedule.
- Firebase project printhub-portal-app stores orders/settings, provides staff login,
  and holds the public `board` collection (order code and status only).
  Browser configuration comes from the FIREBASE_* variables; publish firestore.rules when
  rules change. Only trusted staff should have Firebase accounts: the rules treat every
  signed-in email account as staff, so keep public signup disabled. Customers do not sign in.
- Google Drive belongs to whichever account the admin connects in Settings. New uploads use its
  private PrintHub Orders folder and support up to 25 MiB each. A folder
  created before this rename keeps its old name in Drive; the app finds it by ID.
- Google Drive is the only file-storage service, including the payment QR.
  If Drive is disconnected, uploads stop until staff reconnect it.

This app requires the Vercel backend; uploading just the static files to a
static host is insufficient for Drive, private downloads, or file cleanup.

## Production environment variables
Store these in Vercel, never in website source or GitHub:
- FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, FIREBASE_APP_ID:
  the Firebase web app settings. /api/public-config serves them to the pages,
  so the repo holds no project values. Browsers still receive them; they are
  identifiers, and security comes from firestore.rules and staff sign-in.
- GOOGLE_DRIVE_CLIENT_ID
- GOOGLE_DRIVE_CLIENT_SECRET
- GOOGLE_DRIVE_REDIRECT_URI:
  https://printhub-portal.vercel.app/api/drive-callback
- GOOGLE_DRIVE_ENCRYPTION_KEY: 32 random bytes encoded as base64
- CRON_SECRET: random secret for the scheduled cleanup route

Use sensitive variables for secrets. Do not replace the encryption key without
re-encrypting existing connection data and file receipts: the key is needed
for existing uploads as well as the saved Google connection.

## Connect or reconnect Drive
Enable Google Drive API in the shop Google Cloud project. Configure a Web OAuth
client with the redirect URI above and only the drive.file scope. Set the OAuth
app to Production; Testing refresh tokens expire after seven days. Branding
uses the customer homepage and /privacy.html.

In the admin website, open Settings > Connect Google Drive and authorize the
shop account. The callback verifies the account and saves an AES-256-GCM
ciphertext in settings/storage. The decryption key stays only in Vercel.
Public reads of that document expose ciphertext, not the refresh token.
Reconnect from Settings if Google authorization is revoked.

## Files, expiry, and deletion
Uploads/downloads use 4 MiB chunks to stay below Vercel's per-request limit.
Staff open and print private files using their existing Firebase session.
The Delete button removes uploaded files before deleting the order; cleanup
failures keep the order available for retry. Direct deletion in Firebase does
not run file cleanup.

Drive files become unavailable through the website 10 days after upload.
Vercel calls /api/cleanup-files daily at 16:00 UTC (midnight Manila; invocation
may occur within that hour). It authenticates with the CRON_SECRET Bearer token
and permanently deletes eligible app-created uploads in the shop folder.
Physical deletion happens on a daily run after expiry. The worker preserves
order records, recent files, folders, unrelated Drive files, and payment QR.
Failures or a processing backlog are retried on later daily runs. Completed
uploads without orders are covered too. The public payment QR is stored in a
separate Shop Payment QR folder and is excluded from automatic expiry.
Admin QR uploads are resized before saving; the server allows images up to
2 MiB. Anonymous order creation requires Drive file metadata.

## Page counts and pricing
PDF.js counts PDF pages locally; PPTX counts one page per slide, including
hidden slides. JPG, PNG, BMP, and WebP default to one page each. Other formats,
multi-page GIF/TIFF, encrypted PDFs, and detection failures require a manual
count from print preview. Export Word/Excel to PDF for reliable automatic
pagination. Staff should verify customer counts.

Totals use selected pages (overlapping ranges count once) × copies × rate.

## Verification
Use Node.js 22 or newer:

    node --test --experimental-test-isolation=none tests/*.test.cjs

The suite covers encryption, private access, chunked upload/recovery, download
validation, receipt-protected deletion, payment QR safety, and expiry/cleanup.
A live 25 MiB upload, authenticated byte-identical download, and deletion were
verified during setup. Temporary verification files, orders, and accounts were
removed. Commit completed changes before publishing updates.
