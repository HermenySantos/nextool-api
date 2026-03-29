# NexTool API - Your Autopilot Business

A multi-purpose developer utility API that runs on Cloudflare Workers (free) and sells on the RapidAPI marketplace. Zero maintenance, zero hosting costs, passive income.

## What's Included

| Endpoint Group | Description |
|---|---|
| `/qr/generate` | QR code generation (SVG/BMP, custom colors) |
| `/meta/extract` | Website meta/OG tag extraction |
| `/text/analyze` | Text analytics (readability, keywords, word count) |
| `/text/slug` | URL slug generation |
| `/crypto/hash` | Hashing (MD5, SHA-1, SHA-256, SHA-512) |
| `/crypto/encode` | Base64 & URL encode/decode |
| `/crypto/jwt-decode` | JWT token decoder |
| `/random/*` | UUIDs, passwords, lorem ipsum, colors, numbers |
| `/ip/lookup` | IP geolocation (via Cloudflare) |
| `/color/convert` | Color format conversion (HEX/RGB/HSL/CMYK) |
| `/color/contrast` | WCAG contrast ratio checker |
| `/json/*` | Validate, format, diff, and convert JSON to CSV |

---

## SETUP GUIDE (10 minutes, one-time)

### Step 1: Create a Free Cloudflare Account (2 min)

1. Go to https://dash.cloudflare.com/sign-up
2. Sign up with your email
3. You do NOT need a domain or paid plan

### Step 2: Deploy the API (3 min)

Open your terminal in this project folder and run:

```bash
# Login to Cloudflare (opens browser)
npx wrangler login

# Deploy the API (takes ~10 seconds)
npm run deploy
```

After deploying, Wrangler will print your live URL. It will look like:
```
https://nextool-api.<your-subdomain>.workers.dev
```

Test it by visiting that URL in your browser - you should see the API info JSON.

### Step 3: Create a RapidAPI Provider Account (3 min)

1. Go to https://rapidapi.com/auth/sign-up
2. Create an account
3. Go to https://rapidapi.com/provider
4. Click "Add New API"
5. Name: `NexTool API`
6. Description: `Swiss Army Knife API for developers. QR codes, meta scraping, text analysis, hashing, random data, IP geolocation, color conversion, JSON tools.`
7. Category: `Tools`

### Step 4: Import the OpenAPI Spec (2 min)

1. In your RapidAPI provider dashboard, go to your API's "Definition" tab
2. Click "Import from file" or "Import OpenAPI"
3. Upload the `openapi.yaml` file from this project
4. Update the `servers` URL in the spec to match your Cloudflare Workers URL
5. RapidAPI will auto-generate all the documentation

### Step 5: Set Pricing (1 min)

In the "Monetize" tab of your RapidAPI listing:

| Plan | Price | Rate Limit |
|---|---|---|
| BASIC (free) | $0/month | 50 requests/day |
| PRO | $5/month | 500 requests/day |
| ULTRA | $10/month | 5,000 requests/day |
| MEGA | $25/month | 50,000 requests/day |

### Step 6: Connect PayPal for Payouts (1 min)

1. Click your avatar in RapidAPI → "Personal Payouts"
2. Link your PayPal account
3. Done! Payouts arrive monthly.

---

## Revenue Math

After RapidAPI's 25% fee:
- 2 PRO subscribers = **$7.50/month**
- 1 ULTRA subscriber = **$7.50/month**
- 3 PRO + 1 ULTRA = **$18.75/month**

RapidAPI's organic marketplace traffic means developers will discover your API without any marketing.

---

## Development

```bash
# Run locally
npm run dev

# Run tests
npm test

# Type check
npm run typecheck

# Deploy
npm run deploy
```

## Tech Stack

- **Runtime**: Cloudflare Workers (100K free requests/day)
- **Framework**: Hono
- **Language**: TypeScript
- **Tests**: Vitest (30 tests, all passing)
