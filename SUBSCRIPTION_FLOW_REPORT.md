# Lumeo billing: Razorpay Test Mode

## Flow
Register or sign in, choose Basic, Standard or Premium, the server creates a Razorpay order at its own price, Razorpay Checkout opens, then the server verifies. Profiles, Browse and Watch open only with an active plan. Existing active subscribers go straight through.

## When a plan is activated
Both routes use one function, which reads the payment back from Razorpay with the test key and requires: status `captured`, and matching order, amount and INR.
- Browser route (`POST /api/billing/verify`): also requires the signed-in owner and a valid HMAC-SHA256 of `order_id|payment_id` using the key secret.
- Webhook route (`POST /api/billing/webhook`): also requires a valid HMAC-SHA256 of the raw body using the webhook secret. It covers a closed browser.

Duplicate and simultaneous deliveries activate once. A failed attempt can be retried on the same order. A later failure never reverses a paid order.

## Why no real money can be taken
- Key IDs other than `rzp_test_...` stop the server at startup, and are refused again at request time and by the browser before Checkout opens.
- Live payment events: Razorpay's payload is not relied on for a mode flag. Only orders created here with a test key are processed, and each capture is looked up with the test key, which cannot see live payments.

## Server variables (local `.env` and Render)
| Variable | Value |
|---|---|
| RAZORPAY_KEY_ID | rzp_test_... |
| RAZORPAY_KEY_SECRET | the test key secret |
| RAZORPAY_WEBHOOK_SECRET | a different secret that you choose for the webhook |
| BILLING_PURCHASES_ENABLED | true (production default is now false) |
| ENFORCE_SUBSCRIPTION | true |
| MOCK_PAYMENTS | false |

Also keep `NODE_ENV=production` on Render, with your existing variables. `STRIPE_*` variables are no longer read. Vercel still needs `BACKEND_URL`; it needs no Razorpay variables.

## Razorpay dashboard (Test Mode)
1. Generate test API keys.
2. Set payment capture to automatic.
3. Add a webhook to `https://<your-render-service>/api/billing/webhook` with your own secret and the events `payment.captured`, `order.paid`, `payment.failed`.

A webhook cannot reach `localhost`; use a public tunnel to test it locally. Without it, the browser route still activates captured payments.

## Data
No records are migrated, changed or deleted. Stripe fields and payment history remain. Both `stripe_test` and `razorpay_test` payments are excluded from revenue. A Stripe checkout still pending at switch-over will not activate.

## Verified here
| Check | Result |
|---|---|
| Server tests (local MongoDB replica set) | 150 passed, 0 failed, 0 skipped |
| Server typecheck and build | passed |
| Client `tsc` and build | passed |
| Client lint | 0 errors, 3 earlier warnings |
| `git diff --check` (allowing CRLF) | clean |

The two Stripe billing test files were merged into one Razorpay file. `subscription-flow.test.ts` is removed.

## Not verified
- No real Razorpay Test Checkout. Razorpay's order and lookup calls are faked in tests.
- The billing page was not clicked through in a browser.
- The apply script's PowerShell behaviour on Windows.

## Manual test
Use Razorpay's documented test payment details. Check success, failure, closing the window, the webhook showing 200, an existing subscriber, and the admin payments page.

## Limitations
- Refunds and disputes are not handled.
- A new purchase starts a fresh 30 days.
- The `stripe` package is still listed but unused; `npm uninstall stripe` removes it.
