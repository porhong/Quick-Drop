# Quick Drop

Send files from a phone to a meeting room PC. The PC shows a QR code, the phone scans it, and files travel end-to-end encrypted through Supabase. No login. Files are deleted after the session ends or after 60 minutes.

The full specification is in [`Docs/`](Docs/Meeting%20Room%20Quick%20Share%20development%20spec.md).

**Stack:** Vue 3, TypeScript, Vite, Pinia, [AnantUI](https://github.com/AnantBot-tech/AnantUI), Supabase (Auth, Postgres, Storage, Realtime, Edge Functions).

## Install

AnantUI is a private package on GitHub Packages. Once per machine, save a GitHub token (classic) with only the `read:packages` scope:

```bash
npm config set //npm.pkg.github.com/:_authToken=YOUR_TOKEN --location=user
npm ci
```

The packages are published under `@anantbot-tech`. If npm rewrites the alias to `@anantbot-com` when you update them, change it back: that name returns 404.

## Set up the Supabase project

1. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key.
2. Apply the schema and deploy the cleanup function:
   ```bash
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy cleanup
   ```
   Do not run `supabase config push`: `supabase/config.toml` holds local development settings.
3. In the dashboard:
   - **Authentication > Sign In / Providers:** turn on anonymous sign-ins.
   - **Authentication > Rate Limits:** raise the anonymous limit if the office shares one IP address. The default is 30 per hour.
   - **Realtime > Settings:** turn off "Allow public access".
   - **Settings > API keys:** create a secret key named `cleanup`.
4. Put the project URL and that key into `supabase/setup/schedule.sql`, run it in the SQL editor, and do not commit the key.
5. For Turnstile, turn on CAPTCHA protection in Authentication and set `VITE_TURNSTILE_SITE_KEY`.

## Develop

| Command | What it does |
| --- | --- |
| `npm run dev` | App against the project in `.env.local` |
| `npm run dev:local` | App against a local Supabase stack (`supabase start` first) |
| `npm run build` | Type check and production build |
| `npm test` | Encryption and helper tests |
| `npm run test:db` | Access rules, limits and cleanup, on the local stack |
| `npm run test:e2e` | PC and phone in real browsers, on the local stack |

For the local cleanup function, create `supabase/functions/.env` with `CLEANUP_KEY_NAME=default`.

A real phone needs HTTPS, because browsers allow encryption only on secure pages. Test phones against a deployed preview, not `http://192.168...`.

## Where things are

| Path | Contents |
| --- | --- |
| `src/crypto/` | Key exchange, file format and the Web Worker |
| `src/stores/pc.ts`, `phone.ts` | The two sides of a session. Keys stay in closures, outside store state |
| `src/lib/api.ts` | Every Supabase call |
| `src/components/preview/` | Image, HEIC, video and PDF viewer, and the card for notes |
| `src/lib/note.ts` | Text, links, logins and similar notes. They are sent as small encrypted files |
| `supabase/migrations/` | Tables, access rules and database functions |
| `supabase/functions/cleanup/` | Scheduled deletion |

## Deploy

`npm run build` writes static files to `dist/`. The content security policy is built into the page for the configured project. `vercel.json` adds the headers that a page cannot set itself (such as `frame-ancestors`) and sends `/join` to the app. On another host, copy both.

The HEIC converter, `heic-to`, is LGPL-3.0.

## Tests on the real project

Sign the CLI in to the account that owns the linked project, then run `npm run test:db:remote` and `npm run test:e2e:remote`. They need no secret key, only touch sessions they start, and use about 50 anonymous sign-ins, so raise that rate limit first. Turnstile must be off while they run. Set `QUICK_DROP_URL` to test a deployed address in the browser.

Supabase's CDN keeps a copy of each download per login and address. The app uses a one-time address for every download, so access ends with the session. Only the PC that already downloaded a file could repeat its exact old request, and it would get encrypted data.
