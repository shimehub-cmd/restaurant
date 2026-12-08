# Ethiopian Restaurant – Website, QR Menu Ordering & Admin Panel

Node.js + Express + SQLite. No build step. One service does everything.

## What is inside
- **Website** (`/`, `/about`, `/menu`, `/gallery`, `/contact`) – English / አማርኛ switch, Google Maps, social links
- **QR table ordering** (`/t/<table-code>`) – guests scan, order, track status live, call waiter / ask for bill
- **Admin panel** (`/admin`) – live order board (sound alert), menu & categories, photo uploads, tables + printable QR sheet,
  sales reports, staff roles (admin / waiter / kitchen), gallery, contact messages, full website settings

## Demo logins (change them!)
| Role    | Username | Password   |
|---------|----------|------------|
| Admin   | admin    | admin123   |
| Waiter  | waiter   | waiter123  |
| Kitchen | kitchen  | kitchen123 |

Set `ADMIN_PASSWORD` on Render **before the first deploy** to choose the admin password, or use *Password* in the admin sidebar.

## Deploy on Render
Render deploys from a Git repo (it does not accept a zip upload directly):
1. Unzip, create a new GitHub repo and push this folder to it.
2. Render → **New → Web Service** → connect the repo. (`render.yaml` already has the settings.)
   - Build command: `npm install` · Start command: `npm start` · Node 22
3. After deploy open `https://YOUR-APP.onrender.com/` and `/admin`.
4. In Admin → **Tables & QR codes**, print the QR sheet (QR codes use your live Render address).
   If you later add a custom domain, set it under *Website settings → Website address for QR codes* and reprint.

### Keeping data on Render
The free plan has a temporary disk: data resets on redeploy, and the app sleeps after inactivity. That is fine for a demo.
For a real client use a paid instance with a **Disk** (mount `/var/data`) and add the env var `DATA_DIR=/var/data`.

## Run locally
```
npm install
npm start      # http://localhost:3000
```
Environment: `PORT`, `DATA_DIR`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `PUBLIC_URL`, `SEED_DEMO_ORDERS=0` (start without demo sales data).
