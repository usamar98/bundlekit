# BundleKit AI build status

## Implemented

- Public marketing site, pricing, six example PDFs, template gallery, generator pages, and draft legal and support pages.
- Supabase migrations, owner-scoped data reads, account pages, project library, brand kits, and queued generation.
- Editable brief and structured campaign assets, watermarked previews, section rewrites, five themes, A4 and US Letter, and feature-flagged digital product bundles.
- PDF, editable DOCX, TXT, HTML, PNG, JPG, and ZIP exports with package entitlements and private storage.
- Stripe Checkout, verified webhook settlement, purchase history, refunds, idempotent credit transactions, and failed-job credit restoration.
- Access-controlled operations dashboard, consent-aware tracking, canonical URLs, robots, and sitemap.
- Role-protected user directory, customer account activity, generation queue view, and complimentary Agency campaigns for administrators.

## Local verification

- Type checking, ESLint, and the Next.js production build passed.
- Ten automated tests cover both migrations, cross-user access, administrator permissions and complimentary campaigns, Supabase credential configuration, signed Stripe events, refunds, credit restoration, content validation, and PDF, DOCX, PNG, JPG, and ZIP rendering.
- Four production browser checks passed on desktop and mobile. They cover public navigation, pricing, example downloads, and protection of studio and file routes. The authenticated browser scenario requires a configured Supabase test project.
- The public route smoke test verified the sitemap and robots files, the disabled bundle route, and rejection of an unsigned webhook. All six demonstration PDFs rendered as three pages.

## External setup

Apply the SQL migration in your Supabase Dashboard. Configure the app’s Supabase, OpenAI, and Stripe values using [.env.example](.env.example) and follow [the deployment guide](DEPLOYMENT.md). Configure the support contact and review the draft policies before making the site public.

Apply the [admin workspace migration](supabase/migrations/20261210101550_admin_workspace.sql) to enable the user directory and administrator testing. Add the intended verified Supabase user ID to `public.admin_roles`.

A live OpenAI campaign, Supabase account flow, Stripe Checkout purchase and refund, and hosted signed download are pending operator-provided test credentials. Optional analytics integrations require their own tracker IDs and acceptance checks.
