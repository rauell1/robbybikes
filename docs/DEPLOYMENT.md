# Deployment guide

Production runs on **Cloudflare Workers** (OpenNext adapter: `open-next.config.ts`, `wrangler.jsonc`) with **Neon** (PostgreSQL, through Cloudflare Hyperdrive) and **Neon object storage** (photos). `.github/workflows/deploy-cloudflare.yml` builds and deploys every push to `main`. On Workers the database client is created per request (see `lib/db/index.ts`).

## 0. Before you start

Collect from the owner:

- which phone number has WhatsApp (see `docs/BUSINESS-VERIFICATION.md`);
- the confirmed trading/legal name for the footer and terms;
- real photographs and stock data - demo inventory must not ship;
- the production domain.

## 1. Create the database (Neon)

1. Create a project at <https://neon.tech>, region closest to Nairobi (Frankfurt or AWS Africa if available).
2. Copy the **pooled** connection string. It looks like:
   `postgresql://user:password@ep-xxx-pooler.eu-central-1.aws.neon.tech/robbybikes?sslmode=require`
3. Keep it for the next step. The app connects with `postgres-js` and `prepare: false`, which is compatible with Neon's pooled endpoint.

## 2. Connect the repository to Cloudflare

1. GitHub repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` and `ADMIN_SESSION_SECRET` (the build prerenders pages from the database).
2. Repository variables: `NEXT_PUBLIC_GA_ID` (optional). `NEXT_PUBLIC_SITE_URL` is set in the workflow.
3. Do **not** deploy the local demo database; the app has no dependency on it.

## 3. Worker secrets

Set these as Worker secrets (`npx wrangler secret put NAME`, or Cloudflare dashboard, Workers, robbybikes, Settings, Variables and secrets):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string |
| `ADMIN_SESSION_SECRET` | output of `openssl rand -base64 48` - different from local |
| `WHATSAPP_NUMBER` | confirmed WhatsApp number, digits only |
| `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `NEON_OBJECT_STORAGE_BUCKET` | photo storage (step 4) |
| `SOCIAL_TIKTOK_URL` | only once the profile is verified - otherwise leave unset |

Leave `DEMO_MODE` unset. It exists so the local seeder can create a demo administrator; if it is set in production, the demo credentials are shown on the login screen.

## 4. Photo storage

New uploads go to Neon object storage (Neon project `rough-wildflower-25148353`, private bucket `assets`, served through `/api/storage/...`). Set `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION=us-east-2` and `NEON_OBJECT_STORAGE_BUCKET=assets` as Worker secrets (`neon env pull -s object-storage` prints the values). The same settings can point at Cloudflare R2 later (`AWS_REGION=auto`). Workers have no writable disk, so without object storage uploads are refused and admins can only add image links. Photos uploaded to Vercel Blob before the move keep their full public URLs.

Local check: `npm run cf:preview` with the variables in a `.dev.vars` file.

## 5. First deploy

1. Deploy from `main` (merge the pull request first).
2. Run the migrations and create the first administrator from your machine, pointed at Neon:

```bash
DATABASE_URL="postgresql://…neon.tech/robbybikes?sslmode=require" npm run db:migrate
DATABASE_URL="…" npm run db:sample:clear      # if you ever seeded demo data
DATABASE_URL="…" npm run admin:create -- --email owner@example.com --password 'a-long-password'
```

3. Sign in at `https://<domain>/admin/login`, add the first real motorcycle, and check it appears on `/bikes`.

## 6. Domain

1. Add the domain to Cloudflare and list it under `routes` in `wrangler.jsonc` with `"custom_domain": true` (today: `robbybikes.rauell.systems`).
2. Cloudflare issues the certificate. Then set `NEXT_PUBLIC_SITE_URL` in the deploy workflow to the final URL (including `https://`) and redeploy - canonical links, the sitemap, Open Graph images and WhatsApp listing links all derive from it.
4. Submit `https://<domain>/sitemap.xml` in Google Search Console.

## 7. Backups

- **Neon**: enable point-in-time restore (available on paid plans; the free tier keeps a short window). Take a manual backup before bulk imports.
- **Manual dump** (from any machine with the connection string):

```bash
pg_dump "postgresql://…neon.tech/robbybikes?sslmode=require" \
  --no-owner --no-privileges --format=custom --file robbybikes-$(date +%F).dump
```

- **Restore** into an empty database:

```bash
pg_restore --clean --no-owner --no-privileges \
  --dbname "postgresql://…neon.tech/robbybikes?sslmode=require" robbybikes-2026-10-24.dump
```

- **Photos**: object storage is the source of truth for uploads. Keep the original photographs on the dealership's own drive as well - storage is a serving layer, not an archive.
- Test a restore into a scratch database at least once before launch, and again after any schema change.

## 8. Ongoing operations

| Task | Command / place |
| --- | --- |
| Add or reset an administrator | `npm run admin:create -- --email … --password '…'` with `DATABASE_URL` set |
| Apply a new migration | `npm run db:migrate` (or automatic on the next deploy if you wire it) |
| Remove demo content | `npm run db:sample:clear` |
| Bulk-add stock | `npm run inventory:import -- --file stock.csv` - always `--dry-run` first |
| Roll back code | `npx wrangler rollback` (or Cloudflare dashboard, Workers, robbybikes, Deployments) |
| Roll back schema | Neon point-in-time restore, then redeploy the matching code |

## 9. Post-launch checklist

- [ ] `npm run build` is warning-free on the deployed commit.
- [ ] `/`, `/bikes`, a real listing, `/brands`, `/contact` load on the production domain.
- [ ] Unknown listing returns 404, and `/admin` redirects to login.
- [ ] `robots.txt` and `sitemap.xml` reference the production domain.
- [ ] A real enquiry submitted on the site appears in `/admin/enquiries`.
- [ ] A real photo uploaded through the console appears on the listing and is served from `/api/storage/...`.
- [ ] Demo listings removed (`npm run db:sample:clear`) and the demo banner no longer appears.
- [ ] `DEMO_MODE` is unset on the Worker.
- [ ] Backup and restore rehearsed.
