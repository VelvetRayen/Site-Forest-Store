# Forest Service

Static storefront (HTML/CSS/JS) with an optional Express + MongoDB backend.

## Structure

```
*.html            Pages (index, store, terms, review, faq, tax, internet, login, profile)
css/              One stylesheet per page + cart.css (shopping cart)
js/               Page scripts, auth.js, cart.js, config.js
assets/img/       logo.png, baner.png
assets/docs/      facture.pdf (invoice template)
server/           Express API (catalog, users, admin login, Discord order webhook)
```

## Frontend

Serve the folder with any static server. Set the API address in `js/config.js` (`apiBaseUrl`).

## Backend

1. `cd server && npm install`
2. Copy `.env.example` to `.env` and fill it in. `DISCORD_WEBHOOK_URL` is the Discord channel webhook that receives every completed order (the URL never reaches the browser).
3. `npm start` (API on port 5000), `npm test` (webhook tests).

Orders are sent to `POST /api/orders` (login required). The server prices every order from its own catalog, saves it in MongoDB, then notifies Discord; failed notifications are retried automatically every 2 minutes (and can be re-sent from the admin page).

Login: the browser sends the Discord token to `POST /api/auth/discord`; the server verifies it with Discord (`DISCORD_CLIENT_ID` must match your app) and returns a signed session token.

Admin dashboard: open `/admin.html` and log in with `ADMIN_PASSWORD`. You can edit product prices (and variant prices), switch products in/out of stock, change order statuses, re-send Discord notifications, delete reviews and block users. The catalog is seeded from `server/catalog.json` the first time the server starts on an empty database; `npm run seed` resets it to that file (this overwrites dashboard edits).


## v2 changes (audit fixes)

**Deploy checklist**
- Set `ALLOWED_ORIGINS` (your Netlify URL) and `NODE_ENV=production` on Render. In production an empty `ALLOWED_ORIGINS` now blocks all cross-origin requests instead of allowing everyone.
- In the Discord Developer Portal, register **both** `https://<site>/login` and `https://<site>/login.html` as OAuth redirect URIs (Netlify pretty URLs).
- On first start MongoDB builds the new unique index `{userId, idempotencyKey}` on `orders` automatically. Existing orders are unaffected.

**Backend**
- `POST /api/orders` accepts an `idempotencyKey`; a retry of the same checkout returns the original order (`duplicate: true`).
- Orders use the verified Discord account (JWT) for identity; email and phone are validated server-side.
- Discord notifications are sent after the response, claimed atomically (`notifying` flag) and retried every 2 minutes.
- Products with variants always display the cheapest variant as the starting price (`From 16 TND`). Products priced "From $x" **without variants** (`recharge-pubg`, `recharge-efootball`, `recharge-bloodstrike`, `recharge-roblox`) cannot be ordered online: the store shows "Contact us". Add real packs as `variants` in `catalog.json` / via the seed route to enable them.
- Reviews must target a catalog product; "Verified Buyer" is computed from Completed orders.
- New `POST /api/tickets` (support tickets: stored, sent to Discord) and admin `GET /api/admin/tickets`, `PATCH /api/admin/tickets/:ticketId`.
- JSON 404/error handlers, `HS256` pinned for JWTs, markdown-escaped Discord embeds, seed route validates before replacing the catalog.

**Frontend**
- Product cards escape all catalog data and use delegated listeners (no inline handlers); search is debounced.
- Fake loading screens removed; pages render immediately.
- One language key (`forest_lang`) site-wide; `index.html` defaults to `lang="en"` and switches to `ar`/`rtl` on demand.
- The cart tells the customer when items are removed or repriced, on every page.


## v3 changes

**Admin (`/admin`)**: left-sidebar dashboard (Overview, Manage Products, Orders, Support Tickets, Reviews, Users, System Status). Sections are routed by hash (`/admin#orders`) and the sidebar becomes a drawer below 900px. The name/role shown in the sidebar is the `PROFILE` constant at the top of `js/admin.js`; the highlight colour is `--accent` in `css/admin.css`.

**Clean routes**: every internal link uses `/store`, `/profile`, `/login`... (see `PAGES` in `js/auth.js` and `netlify.toml`, which serves both `/store` and `/store.html`). The Profile link is injected by `auth.js` only, so a menu can never show it twice.

**Discord login** (works from any page):
- One redirect URI for every page: `<site>/login`. In the Discord Developer Portal add `<site>/login` and `<site>/login.html`. Override with `oauthRedirectUri` in `js/config.js`.
- The login attempt (state + return page) is kept in `localStorage` for 10 minutes, so a callback that opens in a new tab or in-app browser still verifies.
- A callback that lands on any page (not only `/login`) is completed there. Cancelling at Discord shows a message.

**Storefront**: the "Buy Now" button reads "Add to Panel" (`Ajouter au panneau` / `أضف إلى اللوحة` following `forest_lang`).

**Tests**: `node tests/auth.test.js`, `node tests/admin.test.js`, `node tests/store.test.js`, and `cd server && node --test`.


## v4 changes

**Branding**: one logo everywhere. Every header/footer/admin logo tile is `assets/img/logo.png` inside `.server-logo-slot`, styled once in `css/brand.css` (linked on every page). No more "F" letter or cart-emoji placeholders.

**Admin** (`/admin`): refreshed dashboard (greeting + quick actions, icon stat cards, `#00ff44` accent via `--accent` in `css/admin.css`). Code is split into `js/admin.js` (shell, orders, tickets, reviews, users, status) and `js/admin-products.js` (product management), with `css/admin-products.css`.

**Product management**: search + category/status filters, stock toggle, show/hide, duplicate (starts hidden), delete, and an add/edit drawer with live validation, image preview, variants and availability switches.

**Backend (new, existing routes unchanged)**
- `GET /api/admin/products` all products (hidden included)
- `POST /api/admin/products` create, `PUT /api/admin/products/:id` replace, `DELETE /api/admin/products/:id`
- `PATCH /api/admin/products/:id` now also accepts `visible`
- Products have `visible` (default `true`). Hidden products are not returned by `GET /api/products` and cannot be ordered; carts drop them with the usual notice.
- Validation lives in `server/pricing.js` (`prepareProduct`) and is mirrored in `js/admin-products.js`; keep the two in sync.
- The seed route (`/api/products/seed`) replaces the whole catalog, so run it only for a first setup.

**Tests**: `node tests/admin.test.js`, `node tests/admin-products.test.js`, `cd server && node --test` (includes `routes.test.js`, which runs the real `server.js` against in-memory fakes). `tests/e2e-products.js` drives Chromium (`NODE_PATH=<playwright> node tests/e2e-products.js` with the project served on :8123).


## Deploying the API (Render)

The admin product tools need the `server/` folder from the same release as the site. If `/admin` shows a **Read-only mode** notice, or System Status shows *Product management API: Update needed*, Render is still running an older server: redeploy it with the current `server/` folder.

Quick check: open `<API URL>/api/admin/products` in a browser. A JSON `Unauthorized` reply means the new routes exist; `Cannot GET /api/admin/products` means the server is outdated.

## Spin & Win
- Page `/spin` (user menu, login required). Admin: `/admin#spin` for prizes, weights, logos and keys.
- Set `DISCORD_SPIN_WEBHOOK_URL` in Render (never in browser code), then redeploy the API and the site.
