# Deploy BundleKit AI

## Supabase

1. Create a Supabase project. Use a separate project for Stripe testing.
2. Open the Supabase SQL Editor. Paste and run [the BundleKit migration](supabase/migrations/20261209221948_bundlekit.sql) once. It creates the schema, seeds the five templates, enables Row Level Security, and creates the private export bucket.
3. Copy the project URL and publishable key to `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Put the server service role key in `SUPABASE_SERVICE_ROLE_KEY`.
4. In Authentication settings, enable email and password sign-in. Set the Site URL to your app origin and add the exact `/auth/callback` URL to Redirect URLs. Configure SMTP and email confirmation before launch. The default sign-up and recovery links use the PKCE callback. If you customize the templates for confirmation from a different browser, use `/auth/confirm?token_hash={{ .TokenHash }}&type=email` for signup and `type=recovery` for recovery.
5. Apply the [admin workspace migration](supabase/migrations/20261210101550_admin_workspace.sql) after the initial migration. If the initial migration is already installed, run the admin workspace migration in the same project.
6. To grant admin access, verify the intended account in **Authentication → Users** and insert its UUID into `public.admin_roles` in the SQL Editor. The project’s admin role follows that user ID.

Keep the service role key on the web and worker servers. The storage bucket should stay private. [Supabase Next.js auth setup](https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs)

Administrators can use **Administration → Users** to search member accounts and inspect activity. **New test campaign** grants Agency features without an order or credit reservation. Document generation and exports run through the configured worker.

## Lead Follow-Up Assessments

1. Run the [assessment migration](supabase/migrations/20261211102636_lead_follow_up_assessments.sql) in the same Supabase project after the BundleKit schema.
2. In BundleKit, open **Assessments**, create a draft, and publish it. Share the public link. Add `utm_source`, `utm_medium`, and `utm_campaign` to that link to track where submissions came from.

### Calendly OAuth

1. In the same Supabase project's SQL Editor, run [the Calendly OAuth migration](supabase/migrations/20261211141121_calendly_oauth_connections.sql) after the assessment migration.
2. In Calendly, open **Profile → Developer → OAuth apps → Create OAuth app**. Name it **BundleKit AI**, choose **Production**, and enter `https://bundlekit-mauve.vercel.app/api/calendly/oauth/callback` as the redirect URI. If BundleKit uses another domain, use that domain in both the redirect URI and `NEXT_PUBLIC_APP_URL`. [Calendly OAuth setup](https://developer.calendly.com/docs/authentication/creating-an-oauth-app)
3. Select `users:read`, `event_types:read`, `scheduled_events:read`, `webhooks:read`, and `webhooks:write`. Copy the Client ID, Client secret, and Webhook signing key from the confirmation screen. [Calendly scope reference](https://developer.calendly.com/docs/authentication/scopes)
4. In **Vercel → BundleKit → Settings → Environment Variables**, set these values for **Production**.

   | Variable | Value |
   | --- | --- |
   | `NEXT_PUBLIC_APP_URL` | `https://bundlekit-mauve.vercel.app` |
   | `CALENDLY_OAUTH_CLIENT_ID` | Calendly Client ID |
   | `CALENDLY_OAUTH_CLIENT_SECRET` | Calendly Client secret |
   | `CALENDLY_OAUTH_WEBHOOK_SIGNING_KEY` | Calendly Webhook signing key |
   | `CALENDLY_TOKEN_ENCRYPTION_KEY` | A 32-byte random value encoded in base64url |

   Generate the encryption key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`. Save the same key across deployments so BundleKit can read the stored credentials. Redeploy the latest production build after saving the variables. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

5. Open **Assessments → Calendly connections → Connect Calendly** in the live app. Approve the connection. BundleKit loads the account's active event types and registers its booking and cancellation webhook. Select an event in an assessment draft, save it, and publish. Repeat the event selection on any other assessment that should use that connection. Use **Refresh events** after adding or editing event types in Calendly.
6. Take the published assessment with a qualifying response and use its booking button. Check **Confirmed bookings** in that assessment. Cancel the test appointment to verify the count updates. [Calendly webhooks](https://developer.calendly.com/docs/webhooks/overview)

### CRM handoff and campaign reports

1. Run [the CRM handoff and campaign report migration](supabase/migrations/20261211152825_assessment_crm_handoff_and_campaign_report.sql) in the same Supabase project after the assessment migrations.
2. In Make, start a scenario with **Webhooks → Custom webhook**. In Zapier, start a Zap with **Webhooks by Zapier → Catch Hook**. Copy the webhook URL. [Make Custom webhook](https://apps.make.com/gateway) · [Zapier Catch Hook](https://help.zapier.com/hc/en-us/articles/8496288690317-Trigger-Classic-Zaps-from-webhooks)
3. Open the BundleKit assessment, find **CRM handoff**, and save the webhook URL. If you enabled an API key on the Make trigger, paste that key too. Use **Send test lead** to collect a sample in the trigger.
4. Add a CRM create-or-update contact action keyed on `lead.email`. Map `lead.name`, `lead.company`, `lead.score`, `lead.answers`, and the `attribution` fields. Use `event_id` to recognize repeated delivery attempts and filter `is_test = true` when turning on the live scenario or Zap. Newly submitted qualified leads who agree to follow-up are queued for delivery. Temporary failures are retried by the existing Vercel recovery schedule.
5. Add `?utm_campaign=spring-audit` to a published assessment link before sharing it. Open **Assessments → Campaign report** to see leads, qualified leads, and confirmed bookings by assessment and campaign. The report groups repeated submissions by email within each assessment and campaign, and uses the latest submission for qualification. Calendly cancellations update the confirmed count.

### Leads workspace

1. Run [the internal lead CRM migration](supabase/migrations/20261211155734_internal_lead_crm.sql) in the BundleKit Supabase project after the Lead Follow-Up Assessment migration.
2. Open **Leads** in the studio. Existing and new assessment submissions appear here. Repeat submissions for an assessment and email share a stage, note history and follow-up date. The lead shows the latest answers and qualification, along with any active confirmed booking.
3. Open a lead to set its stage, add a private note or schedule a follow-up. Use **Scheduled follow-ups** to see the next dates in order. Use **Mark follow-up done** when you finish.

### Send follow-up email from BundleKit

1. Run [the lead follow-up email migration](supabase/migrations/20261211162013_lead_follow_up_email.sql) in Supabase after the internal lead CRM migration.
2. In Resend, add a domain or subdomain you control. Publish the DNS records Resend shows and wait for the domain to be verified. Create an API key with **Sending access**. [Resend domains](https://resend.com/docs/dashboard/domains/introduction) · [Resend API keys](https://resend.com/docs/api-reference/api-keys/create-api-key)
3. In **Resend → Webhooks**, add `https://bundlekit-mauve.vercel.app/api/email/resend/webhook`. Select `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.failed`, `email.suppressed`, `email.bounced`, and `email.complained`. Copy the signing secret from the webhook details. [Resend webhook events](https://resend.com/docs/webhooks/event-types) · [Resend signing secret](https://resend.com/docs/webhooks/verify-webhooks-requests)
4. In **Vercel → BundleKit → Settings → Environment Variables**, set these values for **Production** and redeploy. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables)

   | Variable | Value |
   | --- | --- |
   | `RESEND_API_KEY` | Resend sending API key |
   | `RESEND_FROM_EMAIL` | An address on the verified domain, such as `followup@mail.example.com` |
   | `RESEND_WEBHOOK_SECRET` | Signing secret from the webhook details |

5. In **Leads**, open a lead who agreed to follow-up, choose **Compose email**, and send a message. **Lead history** shows the message and its status. Use **Refresh history** to check for a new delivery update. Replies go to the sender's confirmed BundleKit account address. For your first test, submit an assessment using a recipient inbox you control and select the follow-up checkbox.

## OpenAI and the worker

Set `OPENAI_API_KEY` and `OPENAI_MODEL`. Choose an account-accessible Responses API model that supports Structured Outputs. Use the catalog rates for that model in `OPENAI_INPUT_USD_PER_MILLION` and `OPENAI_OUTPUT_USD_PER_MILLION` to show cost estimates. Verify token usage and delivery cost in a test project before enabling live purchases. [OpenAI Structured Outputs](https://platform.openai.com/docs/guides/structured-outputs)

For local development and self-hosting, install Node dependencies with `npm ci --include=dev`. On a Linux worker host, install Chromium and system dependencies with `npx playwright install --with-deps chromium`. On Windows, `npx playwright install chromium` installs the browser. Set `CHROMIUM_EXECUTABLE_PATH` when selecting an existing Chromium binary. Use an operating-system user and hosts appropriate for browser rendering, and enable `CHROMIUM_SANDBOX` where supported.

For local development and self-hosting, run `npm run worker` with access to Supabase and OpenAI. Give it time to drain its current job on shutdown.

## Stripe

Use an eligible Stripe account and USD one-time payments. BundleKit creates inline Stripe prices from its server-side package catalog.

1. Start with `STRIPE_MODE=test` and your Stripe test secret in `STRIPE_SECRET_KEY`.
2. Use the Stripe CLI to forward events to your local app. Copy its signing secret to `STRIPE_WEBHOOK_SECRET`.

   ```text
   stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded --forward-to http://localhost:3100/api/payments/stripe
   ```

3. In test mode, create a new project, complete Checkout with a Stripe test card, confirm its credit balance, then refund the payment in Stripe and verify the adjusted purchase history.
4. Register the public HTTPS endpoint `/api/payments/stripe` in the Stripe Dashboard for the event types above. Pin the endpoint to the Stripe API version configured by the installed SDK. Set the signing secret generated for that endpoint.
5. When you are ready to accept payments, use a separate Supabase production project and set `STRIPE_MODE=live` with the live secret and webhook signing secret.

Refunds are initiated by the operator from the Stripe Dashboard. [Stripe Checkout fulfillment](https://docs.stripe.com/checkout/fulfillment) · [Webhook signatures](https://docs.stripe.com/webhooks/signature)

## Optional tracking

Fill in the desired public analytics variables in [.env.example](.env.example). GA4 and Google Ads use the Google Tag. Google Ads also needs the conversion label. Meta requires the Pixel ID. To enable server-side Meta tracking, set its access token and the Graph API version. TikTok needs the studio’s actual Pixel ID. PostHog needs the public project key and its ingest host.

For hackathon tracking, set `NEXT_PUBLIC_HACKATHON_TRACKER_URL` to the actual approved HTTPS script URL. If the organizers require a separate identifier or API call, obtain their integration details first. The app uses optional tracking after consent and keeps UTM attribution with purchases when consent allows it. Test tracking with your own IDs before publishing.

## Vercel from GitHub

1. Import [usamar98/bundlekit](https://github.com/usamar98/bundlekit) into Vercel and use `main` as the production branch.
2. Use the repository root as the Root Directory. [vercel.json](vercel.json) selects Next.js, installs the locked dependencies, and directs the Next.js builder to `.next`.
3. Set `NEXT_PUBLIC_APP_URL` to the assigned HTTPS production domain. Add the Supabase, OpenAI, and Stripe variables from [.env.example](.env.example). In **Settings → Environment Variables**, enable **Automatically expose System Environment Variables** for Vercel Workflows.
4. Once the `main` deployment is Ready, open the production domain listed under **Settings → Domains**. Generate a campaign brief and check the corresponding run in **Workflows**. Approve the brief and generate the preview and campaign, then download a PDF.

Vercel starts a workflow when a job is queued and packages Chromium with the deployment. The `bundlekit-generation-recovery` schedule checks for older queued jobs and expired leases every 15 minutes, with timing subject to the project's plan. Check its execution history in **Schedules**. The worker uses the existing Supabase tables and private export bucket. [Vercel Workflows](https://vercel.com/docs/workflows) · [Vercel Schedules limits](https://vercel.com/docs/schedules/limits)

## Self-hosted web process

Set all configured environment variables before running `npm run build`. Set `NEXT_PUBLIC_APP_URL` to the final HTTPS origin. Start the build with `npm run start`, and send traffic to port 3100 through your host’s HTTPS gateway. Run the generation worker separately. Public examples are committed with the source and can be recreated with `npm run examples`.

Before launch, review the draft legal pages, configure the support email, check SMTP and account recovery, and confirm cross-user access, generation, ZIP downloads, successful billing, and a refund in a test project. Protect the secret values, confirm the private bucket, and monitor queued jobs, worker errors, and Stripe webhook failures.

## Optional authenticated browser test

Point the app at a dedicated Supabase test project with the migration applied. Temporarily disable email confirmation on that test project, then run the browser suite with `BUNDLEKIT_AUTH_TEST=true`. The test creates a unique account and project. For production, keep confirmation enabled and verify confirmation and recovery manually.
