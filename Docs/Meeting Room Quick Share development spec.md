# Meeting Room Quick Share: development spec

Dec 23, 2026 · @Keat Porhong

A phone scans a QR code on the meeting room PC, sends files encrypted end to end, and the PC previews or downloads them. No login is needed, and a session’s files are deleted after it ends or after 60 minutes.

## Scope and requirements

Version one moves files one way, from phones to one meeting room PC, through a browser on both sides.

**In scope**

- The PC starts a session and shows a QR code; a phone joins by scanning it.
- Phones send photos, PDFs, videos and Office files, with upload progress.
- The PC previews images, PDF and video, and can download any file.
- Files, file names and file types are encrypted end to end.
- Ending or expiring a session blocks access at once and triggers deletion.

**Out of scope**

- PowerPoint, Word and Excel preview: these are download-only, so presenters export slides to PDF.
- Accounts, history, PC-to-phone transfer, and joining by typed code.

| Limit | Version one value |
| --- | --- |
| Session length | 60 minutes. The PC can extend it by 5 to 240 minutes at a time, up to 8 hours in total |
| PC tab closed or offline | Session ends after 5 minutes |
| QR code | Single use, valid 5 minutes |
| Phones per session | 5 |
| File size | 45 MB each |
| Files per session | 20, up to 300 MB in total |

**Before launch:** get IT approval in writing. The tool sends files around a personal-device restriction, through an outside cloud, in a form IT cannot inspect.

## Architecture

Both browsers talk only to Supabase; there is no separate backend server. The QR code is the one channel Supabase never sees, so it carries what proves each side is genuine.

*Diagram: Keys stay on the phone and PC; Supabase holds only ciphertext (system architecture · two browsers and Supabase)*

+ Meeting room PC · Creates the one-time key pair · Shows the QR code · Decrypts, previews, downloads
+ Phone · Checks the PC key fingerprint · Encrypts files and names · Uploads ciphertext
+ Supabase
  + Postgres · Sessions, members · Access rules
  + Realtime · Sends a change · signal, no data
  + Storage · Private bucket · Encrypted files
  + Cleanup job · Runs every minute · Deletes old files
+ Meeting room PC ⇢ Phone: QR code, by camera only · token, secret, fingerprint
+ Meeting room PC ↔ Supabase: public key out, ciphertext in
+ Phone ↔ Supabase: public key in, ciphertext out

| Part | Choice |
| --- | --- |
| App | Vue 3, TypeScript, Vite, Vue Router, Pinia |
| Identity | Supabase anonymous sign-in, invisible to the user |
| Data | Postgres with Row Level Security; all writes through database functions |
| Uploads | `tus-js-client`, Supabase resumable uploads |
| Encryption | `@noble/post-quantum` 0.8.1 for key exchange, browser WebCrypto for files |
| Preview | PDF.js, plus a HEIC converter for iPhone photos |
| Cleanup | Supabase Cron calling one Edge Function |

Keep the private key, session keys and decrypted files in memory only, never in Pinia persistence, `localStorage` or logs.

## Pairing and encryption

The phone and PC agree on a key with X-Wing, a hybrid of ML-KEM-768 (post-quantum) and X25519 (classic), then encrypt files with AES-256-GCM. An attacker must break both halves of the key exchange.

The working module is `crypto.js`, delivered with this spec. Use it as it is rather than rewriting it from this description.

### QR code content

```
https://<app-domain>/join#t=<token>&s=<secret>&f=<fingerprint>
```

| Field | Value | Does Supabase see it? |
| --- | --- | --- |
| `t` | 32 random bytes, hex | Yes: the PC stores its SHA-256 hash, the phone sends the token to join |
| `s` | 32 random bytes, base64url | Never |
| `f` | SHA-256 of the PC public key, base64url | Never sent; it can be computed from the public key |

Everything sits after the `#`, which browsers do not send to the web server. The phone reads it, then clears it from the address bar with `history.replaceState`.

### Pairing steps

1. The PC signs in anonymously, creates a key pair and calls `start_session`.
2. The PC creates `t` and `s`, calls `create_join_token` with the hash of `t`, and keeps `s` in memory under the returned token ID.
3. The phone scans, signs in anonymously and calls `join_session` with `t`.
4. The phone checks the returned public key against `f`. On a mismatch it stops and shows an error.
5. The phone runs the key exchange, mixes in `s`, and calls `submit_handshake` with the ciphertext and a confirmation tag.
6. The PC finds `s` by the member’s `join_token_id`, derives the same key and checks the tag. It calls `confirm_member` only if the tag is valid.
7. The phone sees `confirmed_at` and enables file picking. The PC shows a fresh QR code for the next phone.

### Key derivation

- **Input:** X-Wing shared secret, followed by the QR secret `s`.
- **Salt:** SHA-256 of the version label, session ID, member ID, PC public key and key-exchange ciphertext.
- **Function:** HKDF-SHA-256, producing one AES-256-GCM header key and one HMAC-SHA-256 confirmation key.

### File format

- Each file gets its own random 256-bit key and is encrypted in 4 MiB chunks, each with a 16-byte tag.
- The chunk number and a “last chunk” flag form the nonce. Reordered, missing or changed chunks therefore fail to decrypt.
- The file name, type, size and file key are encrypted together as the header, using the member’s header key.
- The header is bound to the session, member and file ID, so it cannot be moved to another file.

### What this does not protect

- Supabase still sees file sizes, times and IP addresses.
- Files downloaded to the PC are not encrypted.
- Whoever controls the web app’s code could change it to leak keys. Use a strict content security policy, pinned dependencies and no third-party scripts except Turnstile.
- `@noble/post-quantum` does not claim constant-time execution. Keys that live for one session limit that exposure.

## Database and access rules

Browsers can read only their own open session and cannot write to any table directly. Every write goes through a database function that checks the caller. The full migration is in `schema.sql`, delivered with this spec.

| Table | Holds |
| --- | --- |
| `sessions` | PC user, public key, expiry, last-seen time, closed time |
| `join_tokens` | Hash of each QR token, expiry, used time; browsers cannot read it |
| `session_members` | Each phone, its key-exchange ciphertext, tag and confirmed time |
| `files` | Storage path, encrypted size, encrypted header, status |

| Function | Caller | Purpose | Errors |
| --- | --- | --- | --- |
| `start_session` | PC | Closes the PC’s older sessions, opens a new one | `not_signed_in` |
| `create_join_token` | PC | Replaces the unused QR token | `session_closed` |
| `join_session` | Phone | Uses the token once, returns the public key | `not_signed_in`, `qr_expired`, `session_closed`, `session_full` |
| `submit_handshake` | Phone | Stores ciphertext and tag, once only | `handshake_rejected` |
| `confirm_member` | PC | Approves the phone after the tag check | `handshake_rejected` |
| `add_file` | Phone | Checks limits, reserves a storage path | `session_closed`, `session_limit` |
| `complete_file` | Phone | Marks an uploaded file ready | `upload_missing` |
| `touch_session` | PC | Heartbeat, every 60 seconds | None |
| `end_session` | PC | Closes the session at once | None |

### Access rules

- A session is open only if it is not closed, not past its expiry, and seen within the last 5 minutes. Every rule checks this.
- The PC reads all members and files in its session. A phone reads only its own.
- A phone can upload only to a path that `add_file` reserved for it. Only the PC can download, and only files marked ready.
- Realtime sends an empty `changed` signal on the private channel `session:<id>`; the browser then reads the tables again.

### Supabase settings

- Create a private bucket named `drops` with a 47,200,000-byte limit and only `application/octet-stream` allowed. This fits the Free plan’s 50 MB cap.
- Enable anonymous sign-ins and Turnstile. The default limit is 30 anonymous sign-ins per hour per IP address, so raise it if the office shares one address.
- Turn off “Allow public access” in Realtime settings.

## Cleanup

Access stops the moment a session closes; a job that runs every minute then deletes the stored files. The Edge Function is in `cleanup.ts`, delivered with this spec.

1. Close sessions that expired or lost their PC, and list up to 50 closed ones.
2. Delete each session’s files through the Storage API. Deleting them with SQL would leave orphaned files.
3. Delete the session row 10 minutes after closing, once its folder is empty. The wait catches uploads that finish late.
4. Delete anonymous users older than 24 hours with no session left.

A failed deletion keeps its row, so the next run retries it. Alert on `cleanup_failed` in the function logs.

### Schedule

Create a secret key named `cleanup`, store it in Vault with the project URL, set `verify_jwt = false` for the function, then run:

```sql
select cron.schedule('quick-share-cleanup', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets
            where name = 'project_url') || '/functions/v1/cleanup',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', (select decrypted_secret from vault.decrypted_secrets
                 where name = 'cleanup_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
$$);
```

Supabase warns that database login roles can read this key while a request is queued. Give direct database logins only to people trusted with it.

An abandoned upload can leave partial encrypted data in Storage. Its upload link expires after 24 hours; confirm during testing that Supabase then removes the partial data.

## Screens and preview

There are two routes: `/` for the PC and `/join` for the phone. All text needs English and Khmer versions.

| Screen | State | What the user sees |
| --- | --- | --- |
| PC | Ready | “Start session” button |
| PC | Waiting | Large QR code, 5-minute countdown, automatic new code on expiry |
| PC | Active | File list, connected phones, time left, small QR code, “End session” |
| PC | Preview | Full-screen file with next, previous, download and close |
| PC | Ended | Reminder to delete downloaded files, “Start new session” |
| Phone | Joining | “Connecting securely” |
| Phone | Ready | “Choose photos” and “Choose files” buttons |
| Phone | Sending | Progress per file, with retry and cancel |
| Phone | Ended | “This session has ended” |
| Phone | Error | QR expired, session full, or security check failed, each with “Scan again” |

- Refreshing the PC page loses the keys. Warn before leaving, and start a new session after a refresh.
- Set a timer from `expires_at`, and re-read the tables every 10 seconds in case a Realtime signal is missed.
- Encrypt and decrypt in a Web Worker so the page stays responsive.

### Preview rules

| File | Behaviour |
| --- | --- |
| JPEG, PNG, WebP, GIF | Shown in the page |
| HEIC | Converted to JPEG on the PC after decryption |
| PDF | PDF.js viewer |
| MP4, WebM | Browser video player; download if the codec is unsupported |
| Office files and everything else | Download only |
| HTML and SVG | Download only, never displayed |

Decide the type from the file’s first bytes after decryption, never from the name or type the phone sent. Clear preview links with `URL.revokeObjectURL` when a file closes.

### PDF viewer

- Full screen, fit to page, zoom, and page keys that work with a presentation clicker.
- Draw the current page and its neighbours only.
- Host the PDF.js worker, fonts and character maps with the app, for Khmer text.
- Keep PDF.js up to date, and leave PDF scripting and form scripts off.
- Ask for a PDF password on the PC and never store it.

## Build tasks

Build in this order; each step is done when its condition holds.

- [ ] **Network check:** the meeting room PC can open the app’s domain and `*.supabase.co`, including WebSocket connections.
- [ ] **Foundation:** Vue project, Supabase project, `schema.sql` applied, settings made. Done when a test user cannot read another user’s session.
- [ ] **Pairing:** start, QR, join, key exchange, confirmation. Done when a phone connects and a swapped public key is rejected.
- [ ] **Transfer:** encrypt, resumable upload, live list, decrypt, download. Done when a 45 MB file arrives with an identical SHA-256.
- [ ] **Preview:** images, HEIC, PDF and video. Done when a real Khmer PDF displays correctly on the PC.
- [ ] **Cleanup:** end, expiry, heartbeat, scheduled job. Done when a closed session leaves no files, rows or old anonymous users.
- [ ] **Hardening:** content security policy, Turnstile, dependency pinning, log review. Done when no key, secret or file name appears in any log.
- [ ] **Launch:** acceptance tests pass and IT approval is recorded.

### Upload settings

- Endpoint: `https://<project-ref>.storage.supabase.co/storage/v1/upload/resumable`
- Upload chunk size: exactly 6 MB, as Supabase requires. This is separate from the 4 MiB encryption chunks.
- Set `x-upsert` to `false`, content type to `application/octet-stream`, and the object name to the path from `add_file`.
- Send the current user token before each request, and refresh it when it expires.

## Acceptance tests

The SQL and encryption code passed 62 automated checks on December 23, 2026, using a local Postgres with stand-ins for Supabase Auth, Storage and Realtime. The cleanup function has only been checked for syntax. Repeat everything below on the real project.

| Area | Test | Expected result |
| --- | --- | --- |
| Pairing | Scan the same QR code twice | Second phone gets `qr_expired` |
| Pairing | Replace the PC public key in the database | Phone stops with a security error |
| Pairing | Submit a tag made with the wrong QR secret | PC does not confirm the phone |
| Access | Read or upload to another session | Denied |
| Access | Download after the session ends | Denied immediately |
| Encryption | Open a stored file from the Supabase dashboard | Unreadable; name and type not visible |
| Encryption | Change, reorder or cut stored chunks | Decryption fails with a clear message |
| Transfer | Turn Wi-Fi off and on during a 45 MB upload | Upload resumes |
| Transfer | Send a 21st file, or exceed 300 MB | `session_limit` |
| Preview | Khmer, password-protected and 200-page PDFs | Correct text, password prompt, smooth paging |
| Preview | Rename an HTML file to `.pdf` | Not displayed |
| Cleanup | End a session with 20 files | Files gone within 2 minutes, rows within 12 |
| Cleanup | Close the PC browser without ending | Access stops after 5 minutes, then files are deleted |
| Cleanup | Make one file deletion fail | Retried on the next run |
| Devices | iPhone Safari, Android Chrome, PC Edge and Chrome | Full flow works |

## Open decisions

- **IT approval:** who signs off, and may company files pass through Supabase?
- **Region:** which Supabase region is acceptable for company data?
- **Hosting:** which domain will serve the app?
- **Limits:** are 45 MB per file and 60 minutes enough? Larger files need a paid Supabase plan and changes to the limits in `schema.sql`.

## Sources

- [Supabase: anonymous sign-ins](https://supabase.com/docs/guides/auth/auth-anonymous)
- [Supabase: Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)
- [Supabase: resumable uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads)
- [Supabase: file limits](https://www.supabase.com/docs/guides/storage/uploads/file-limits)
- [Supabase: upload FAQ](https://supabase.com/docs/guides/storage/uploads/faq)
- [Supabase: scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions.md)
- [Supabase: securing Edge Functions](https://supabase.com/docs/guides/functions/auth.md)
- [noble-post-quantum](https://jsr.io/@noble/post-quantum@0.8.0)
- [X-Wing draft](https://datatracker.ietf.org/doc/html/draft-connolly-cfrg-xwing-kem-09)
