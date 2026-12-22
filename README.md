# Lumeo

An original streaming platform built as a MERN internship project: Next.js, Express, MongoDB, Groq and Razorpay (Test Mode).

**Features:** accounts with profiles, devices and suspicious-sign-in alerts; video streaming with HTTP Range requests and resume across devices; series with seasons, automatic next episode and skip intro; Kids profiles; three INR plans with Razorpay; AI recommendations with feedback; an admin dashboard with analytics, uploads, CSV export and an audit log.

See `PROJECT_STATUS.md` for what has been built, what has been tested, and the known limitations.

## Requirements

Node.js 20 or newer, a MongoDB Atlas free cluster, and optionally a Groq key, Razorpay Test Mode keys and an SMTP account.

## Run it locally

```bash
# server
cd server
cp .env.example .env     # fill in MONGODB_URI, ACCESS_TOKEN_SECRET and CLIENT_URL
npm install
npm run seed             # 12 sample titles
npm run dev              # http://localhost:5000

# client (new terminal)
cd client
echo NEXT_PUBLIC_API_URL=http://localhost:5000 > .env.local
npm install
npm run dev              # http://localhost:3000
```

Create the first admin: register in the app, then `npm run make-admin -- you@example.com` in `server`, and sign in again.

## Tests

```bash
cd server
# TEST_MONGODB_URI must point to a separate database whose name ends in _test. It is wiped on every run.
npm test
```

## Configuration (server `.env`)

| Variable | Purpose |
|---|---|
| `MONGODB_URI`, `ACCESS_TOKEN_SECRET`, `CLIENT_URL` | Required |
| `SMTP_*`, `EMAIL_FROM` | Emails; without them emails are printed to the console |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Billing (Test Mode keys only) |
| `ENFORCE_SUBSCRIPTION` | `true` requires a plan and respects device limits when streaming |
| `GROQ_API_KEY`, `GROQ_MODEL` | AI ranking; without a key, recommendations use genres and popularity |
| `VIDEO_DIR`, `IMAGE_DIR`, `MAX_VIDEO_MB`, `PUBLIC_API_URL` | Uploads and poster URLs |
| `TRUST_PROXY` | Number of proxies in front of the API (set to 1 on most hosts) |

Never commit `.env` files. Razorpay Test Mode never charges real money; test card details are in Razorpay's documentation.

## Razorpay webhook

In the Razorpay dashboard (Test Mode), add a webhook pointing to `https://<your-api>/api/billing/webhook`, choose the events `payment.captured` and `payment.failed`, and put the secret you choose in `RAZORPAY_WEBHOOK_SECRET`. For local testing use a tunnel such as ngrok.

## Deployment checklist

1. **Database:** Atlas cluster; allow your host's IP addresses; use a dedicated database user.
2. **API:** deploy `server` (`npm run build`, then `npm start`) on a Node host. Set `NODE_ENV=production`, all required variables, `TRUST_PROXY=1` and `PUBLIC_API_URL`.
3. **Client:** deploy `client` (for example on Vercel) with `NEXT_PUBLIC_API_URL` set to the API address.
4. **Cookies:** sign-in cookies use `SameSite=Lax`. Put the site and API on the same registrable domain (for example `app.example.com` and `api.example.com`). If they must be on different domains, the cookies need `SameSite=None; Secure` and CSRF protection.
5. **Files:** uploads are written to local disk, which many hosts erase on redeploy. Use a host with a persistent disk, or move storage to object storage.
6. **Posters:** the API sets `crossOriginResourcePolicy: same-site`; relax it if posters are served from another site.
7. **Secrets:** use new secrets for production, never the development ones.
8. **Seed data:** run `npm run seed` only for demos; remove the sample titles before real use.
