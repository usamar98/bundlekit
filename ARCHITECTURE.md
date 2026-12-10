# BundleKit AI architecture

## Customer workflow

The App Router serves the marketing site and a session-protected studio. Supabase Auth supplies cookie-backed sessions. Project reads use the authenticated client and owner-scoped Row Level Security. Server actions authenticate the account, validate with Zod, and pass the verified account ID to database mutations.

Customers can paste text, extract public website text, or import a PDF or DOCX. The studio stores confirmed text and a source label. URL imports resolve and pin a public address on each hop, limit response size and time, and strip page controls and scripts. Uploaded documents are parsed for text with file, archive, and page limits. AI prompts treat source material as data.

## Jobs and delivery

On Vercel, the enqueue action starts a workflow for the job. It claims the Supabase row with a conditional update, then runs AI generation, rendering, and delivery in durable steps. A scheduled queue callback recovers missed dispatches and expired leases. The standalone worker uses PostgreSQL row locking and `SKIP LOCKED` to claim the same jobs. Both renew the lease during work and record the current stage. A lease token fences delivery so a cancelled or superseded attempt cannot publish results. Export uploads begin with a timed cleanup entry. Successful delivery clears that entry in the same database transaction that registers the export.

The strategist creates an editable brief. After approval, a free job creates a cover and two sample pages. A funded campaign job creates a shared outline, generates a structured object for each selected asset, validates the objects, renders the default files, and commits the delivery. Individual section rewrites preserve other sections. The database records token usage and can estimate OpenAI cost from operator-provided rates.

The HTML templates control document typography, borders, color, page breaks, checkboxes, writing areas, and tables. Chromium prints PDF files and captures the guide cover. Sharp composes that cover into four deterministic promotional images. DOCX exports contain editable paragraphs, lists, and tables. ZIP files include the available formats organized by asset type.

Files are stored in the private `bundlekit-exports` bucket. The download endpoint checks ownership and creates a 60-second signed URL. An export fingerprint includes content, style, and sources. Changed brand kits and edits produce a fresh fingerprint and can be exported again without using credit. Deleting assets or projects queues their files for storage cleanup.

## Payments and entitlements

A purchase starts with a pending order priced from the server catalog and opens a hosted Stripe Checkout Session. Stripe receives the order ID in both Checkout and PaymentIntent metadata. A signed webhook matches the order, mode, amount, currency, and payment intent before database settlement. Checkout return pages show the order status recorded by that webhook.

The settlement transaction deduplicates Stripe event IDs and grants credits once per order. Paid generation locks the account and project before reserving a credit. The lowest eligible package with remaining credits funds the project, and the completed project retains that package’s export entitlement. Permanent technical failure or cancellation restores the reservation. Refunds adjust the ledger from Stripe’s cumulative refunded amount. A partial refund rounds the credit reversal up. Previously spent refunded credits can make the balance negative.

## Feature flags and records

Set `ENABLE_BUNDLE_MODE=true` to expose digital product bundle creation and its public page. Bundle projects reuse the campaign engine with planner, worksheet, and listing asset schemas and prompts.

Operational events and job outcomes are recorded in PostgreSQL. Optional browser tracking respects cookie choices. Verified purchases use the order ID as the conversion identifier. When enabled, Meta Pixel and Conversions API share that identifier. Internal admin access is granted through `admin_roles` and the admin page omits customer emails, source text, and prompts.
