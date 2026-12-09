# BundleKit AI

BundleKit AI turns approved source material into branded lead magnet campaigns. The studio uses Next.js, Supabase, OpenAI Structured Outputs, and Stripe Checkout. Campaign jobs and file rendering run in a separate Node process.

Customers can draft and approve a brief, preview a watermarked cover and two sample pages, buy a prepaid project package, and edit and export a finished campaign. The examples gallery contains six fictional businesses and sample PDFs produced by the document renderer.

## Run the app

Use Node 22.13 or newer.

```powershell
npm ci --include=dev
npx playwright install chromium
Copy-Item .env.example .env.local
npm run dev
```

Open [BundleKit AI locally](http://localhost:3100). The homepage, pricing, templates, and examples can be explored before the external services are configured. Apply the migration in your Supabase project and fill in `.env.local` to enable accounts, generation, and billing.

In a second terminal, start the worker after configuring Supabase and OpenAI.

```powershell
npm run worker
```

## Check the app

```powershell
npm run lint
npm run typecheck
npm test
npm run test:browser
npm run build
```

`npm test` exercises PostgreSQL through PGlite, verifies signed Stripe fixtures, and generates and imports real files using Chromium. `npm run examples` regenerates the committed demonstration PDFs.

- [Deployment and external credentials](DEPLOYMENT.md)
- [Application architecture](ARCHITECTURE.md)
- [Implementation and verification status](BUILD_STATUS.md)
