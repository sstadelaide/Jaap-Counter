# Jaap Counter

The app reads WhatsApp count exports, keeps daily and weekly totals, and exports a 16:9 map poster. The source can be opened locally with browser storage. The GitHub Pages build requires organiser sign-in and stores the shared register in Supabase.

## First deployment

1. Create **Jaap-Counter** in GitHub and enable **Settings → Pages → GitHub Actions**. GitHub Pages serves the app and its supplied poster artwork publicly. Organiser records and custom uploads require sign-in.
2. Create **Jaap-Counter** in Supabase. Run the SQL in `supabase/migrations/202611280001_jaap_counter.sql` once in its SQL editor or through the Supabase CLI.
3. In Supabase Authentication, create the organiser accounts and disable public sign-ups. Add each organiser's Auth user UUID to `public.jaap_organisers`. Set the Site URL and allowed redirect in Authentication → URL Configuration to the published Pages address including its trailing slash. Organisers sign in with email and password through Supabase Auth. Existing passwordless organisers can open a setup link once, then use **Settings & backup → Set or change password**. Configure custom SMTP if setup links need to reach recipients outside the Supabase project team. For SQL Editor setup, replace the placeholder below with the Auth UUID.
   ```sql
   insert into public.jaap_organisers (user_id)
   values ('00000000-0000-0000-0000-000000000000');
   ```
4. In the GitHub repository's **Settings → Secrets and variables → Actions → Variables**, set `SUPABASE_URL` to the project URL and `SUPABASE_PUBLISHABLE_KEY` to its `sb_publishable_…` key. The publishable key is intended for browser use. Keep the Supabase database password, secret key and service-role credentials out of GitHub Pages.
5. Push the source and workflow to `main`, or rerun **Deploy Jaap Counter** after setting the variables. Sign in at the Pages URL, and verify a non-organiser account is denied.
6. From the existing local app, use **Settings & backup → Download backup**. Open the hosted app as an organiser, then **Restore backup**. Review the restore prompt, wait for **Saved to Supabase**, and confirm totals and uploaded logos from another browser. Treat this as a replacement of the destination register. Avoid committing the exported data or any raw chat to GitHub.

## Shared register

Imports, reviews, settings and finalisations save automatically. Each organiser can reload the latest register from Settings. If another organiser saves first, the app keeps the pending tab edits and offers a downloadable backup before reloading. Uploaded logo files are stored in an organiser-only bucket. The published bundle contains only app assets and the existing standard branding. The register retains the count-message text the importer already kept.

Run `node --test core.test.cjs` to verify the existing count model. Run `node build-pages.cjs` to generate the static deploy directory. The built page displays a configuration message until the project URL and publishable key are supplied.

