# Tomato web app

One React application for customers, restaurants, riders and operations. It runs on the Spring Boot backend in the parent folder and shows only what that backend reports.

## Run it

With Docker, from the parent folder: `docker compose up -d --build --wait`, then open http://localhost:3000 (`WEB_PORT` in `.env`).

For development you need Node 22 or newer and a running backend:

```bash
cp .env.example .env.local     # set BACKEND_URL if the backend is not on port 8080
npm install
npm run dev                    # http://localhost:5180
```

| Command | Purpose |
|---|---|
| `npm run build` | Type check and production build in `dist` |
| `npm test` | Unit tests |
| `npm run e2e` | Plays a whole delivery with all four roles in Chrome, against the real backend. The requirements are at the top of [delivery.mjs](e2e/delivery.mjs) |

## Settings

All `VITE_` values end up in the browser, so they must never contain a secret.

| Variable | Purpose | Default |
|---|---|---|
| `VITE_API_BASE_URL` | Backend address, when it is not the same origin. Also add this site to `CORS_ALLOWED_ORIGINS` on the backend, and the backend to `connect-src` in [nginx.conf](nginx.conf) or [vercel.json](vercel.json) | empty: same origin |
| `VITE_DEMO_MODE` | Demo logins and simulated rider GPS | `false` |
| `BACKEND_URL` | Where the development server forwards `/api` | `http://localhost:8080` |

## Try a whole delivery

The quickest way is demo mode: set `VITE_DEMO_MODE=true` for development, or `WEB_DEMO_MODE=true` in the parent `.env` for Docker (then rebuild `web`). The backend needs `PAYMENT_SANDBOX=true`. The demo accounts are ordinary new accounts with random passwords.

1. On the login page, choose **Create demo accounts**. Open one browser tab per role; each tab keeps its own login.
2. As the rider, switch to on duty.
3. As the customer, set a delivery location near the restaurants, order, and pay with the simulated payment.
4. As the restaurant, mark the order ready. The rider gets an offer within a few seconds and has 30 seconds to accept.
5. Watch the tracking page while the rider picks up and delivers.

Operations logs in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the backend settings.

Demo mode does not replace the backend. Accounts, orders, dispatch and tracking are real; only the people, the payment and the rider's movement are simulated, and a banner says so on every page. A failed request always shows as an error, never as sample data.

## How it is organised

| Folder in `src` | Contents |
|---|---|
| `pages` | One folder per role; every page is loaded on demand |
| `components` | Layouts, maps, charts, tracking, orders and shared parts. `ui` holds the shadcn/ui components |
| `services` | One client per backend area, all through the Axios instance in `services/api/client.ts` |
| `hooks` | Server data (TanStack Query), live tracking, offers and rider duty |
| `stores` | Login, cart and delivery location (Zustand) |
| `types/api.ts` | The backend's data, field for field |
| `demo` | Everything that exists only in demo mode |

- **Login:** the token is kept in `sessionStorage`, so it ends with the tab. When the backend rejects it, the user returns to the login page and then to where they were. Roles decide what is shown; the backend decides what is allowed.
- **Payments:** the app never marks an order as paid. It rereads the order until the backend reports the provider's result.
- **Ordering twice:** each cart carries one idempotency key, so a repeated click or a retry after a lost connection cannot create a second order.
- **Live tracking:** the event stream is read with `fetch`, because `EventSource` cannot send the token in a header. It reconnects by itself and says so while it does.
- **Rider location:** sent every 5 seconds from the browser while the rider is on duty. When GPS fails or reports an impossible position, nothing is sent rather than an old position.
- **Shared building blocks:** `MetricStrip`, `Section` and `DataTable` in `components/common` are used by all roles. Give `DataTable` a `card` to replace the table on phones.
- **Dispatch map:** draws only the markers in or near the visible area. Below 1280 px the panels move under the map.

## What it does not show

These are missing in the backend, and the app says so instead of inventing values:

- rider earnings;
- when a dispatch message was published: the dispatch timeline starts when the dispatcher receives it;
- an end date for order lists: the date filter offers today, 7 days, 30 days or any date;
- delivery fees and taxes: customers pay the price of the dishes;
- road routes: maps draw a direct line, and riders open Google Maps for directions;
- a separate "preparing" status: food is prepared from acceptance, so both share one filter.

## Good to know

- Browsers share the location only on `https://` or `localhost`. A deployment with the web container needs TLS in front of it. Vercel provides it: see the [deployment guide](../FREE_DEPLOYMENT_GUIDE.md).
- Phones pause web pages in the background, so riders must keep the page open. A production rider app would be native.
- Map tiles come from OpenStreetMap's public servers, whose policy does not allow heavy use. Use a tile provider for real traffic.
