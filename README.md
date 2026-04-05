# Shopify Order Auto Printer

Local Windows service for Shopify order printing with a built-in dashboard.

This public version is intentionally clean:

- no real store domain
- no API tokens or app secrets
- no saved state
- no print history
- no runtime logs

Clients are expected to configure their own Shopify store, credentials, printer, and print layout.

## Features

- Poll Shopify Admin API for recent orders
- Skip historical orders on first run
- Auto-print only new orders after startup
- Local dashboard for printer selection and layout settings
- Reprint a selected cached order
- Dry-run mode for safe testing
- Windows thermal printer support

## Included

- `src/`: service code
- `ui/`: local dashboard
- `scripts/`: helper PowerShell scripts
- `tests/`: formatter tests
- `.env.example`: configuration template

## Not Included

- `.env`
- `data/state.json`
- `print-jobs/`
- live store credentials
- real customer or order data

## Quick Start

1. Install Node.js on Windows.
2. Copy `.env.example` to `.env`.
3. Fill in your own values:
   - `SHOPIFY_STORE_DOMAIN`
   - `SHOPIFY_ADMIN_API_TOKEN`
     or `SHOPIFY_APP_CLIENT_ID` + `SHOPIFY_APP_CLIENT_SECRET`
   - `PRINTER_NAME`
4. Run:

```powershell
npm start
```

The dashboard will be available at:

- [http://127.0.0.1:4545](http://127.0.0.1:4545)

## Recommended First Run

Use safe settings first:

```env
DRY_RUN=true
INITIAL_SYNC_MODE=skip-existing
IGNORE_TEST_ORDERS=true
```

This lets the operator confirm printer output before sending real jobs.

## Authentication

Supported auth priority:

1. `SHOPIFY_ADMIN_API_TOKEN`
2. `SHOPIFY_APP_CLIENT_ID` + `SHOPIFY_APP_CLIENT_SECRET`
3. Local Shopify CLI login on the same machine

## Files Written At Runtime

- `data/state.json`
- `print-jobs/` when `SAVE_PRINT_JOBS=true`

Both are git-ignored in this public template.

## Helper Scripts

List installed printers:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\list-printers.ps1
```

Register auto-start on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\register-startup-task.ps1
```

## GitHub Push

This directory is ready to become its own repository.

Example:

```powershell
cd D:\codex\senail-pressnails\order-auto-printer-public
git init
git add .
git commit -m "Initial public release"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```
