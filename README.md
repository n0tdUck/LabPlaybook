# Lab Playbook

A self-hostable web app for building **student lab playbooks** from a shared library of techniques.
Pick techniques, and the app orders them by the **MITRE ATT&CK Enterprise matrix** (tactic columns left to right
become sections top to bottom) and produces a polished, self-contained HTML playbook that students can use as-is.

The workflow is modelled on the functions of CISA's Eviction Strategies Tool (start from scratch, from a template
or from an imported file; search and filter; add IDs from pasted text; a cart; review; export), but the
content is your own lab techniques instead of countermeasures.

## Features

- **Sign-in with three roles**
  - **Admin**: exactly one, the address in `ADMIN_EMAIL` (default `nguyenhoaiduc94@gmail.com`). Adds users, sets roles, disables or deletes them, resets passwords, and can edit everything.
  - **Editor**: adds techniques that everyone can see; edits or deletes their own (and the shipped SAMPLE ones); saves shared templates.
  - **Viewer**: browses the library, builds, previews and downloads playbooks. Cannot add or change anything.
  - The admin role cannot be given to anyone else; the server enforces this.
- **Self-service viewer accounts**: anyone with an `@acloud.asia` address (configurable) can create their own
  **viewer** account and reset a forgotten password. Both use a one-time link sent to that mailbox.
- **Database backup**: the SQLite file is kept in **Cloudflare R2** and restored when the container starts,
  and the admin can **export** and **import** the database by hand from the **Backup** page.
- **Technique library**: title, ATT&CK technique (searchable picker with all v20.1 Enterprise techniques), tactic
  (from the Enterprise matrix, limited to the chosen technique's tactics), platforms (Windows, Linux, macOS, Entra ID, AWS),
  difficulty, time, summary, objective, prerequisites, ordered steps with copyable commands, expected result,
  defender's view, clean up and references. Text fields accept simple Markdown.
- **Start a new playbook** three ways: from scratch, from a template, or by importing a `.json` export.
  Admins and editors can write a new technique from the builder and it is added to the playbook straight away.
- **Builder**: search, platform and tactic filters, "Add from text" (pulls T-IDs out of any pasted text), and a cart grouped by tactic.
- **Review & export**: course details, section toggles, matrix-ordered outline, live preview, **Download HTML**, **Export .json**, **Save as template**.
- **Generated playbook** (one HTML file, no external assets, works offline):
  cover with key facts, how-to-use guide, lab environment and rules of engagement, an "attack path at a glance" strip of all
  15 tactics, numbered phases and techniques, step checkboxes with saved progress and a progress bar, Copy buttons on commands,
  colour-coded Expected result / Defender's view / Clean up panels, a notes box, a completion record with sign-off lines,
  a sticky contents sidebar, and a print / PDF layout (A4, a new page per phase, ruled lines for notes).

## Run locally

```bash
npm ci
cp .env.example .env            # optional; edit ADMIN_PASSWORD and SESSION_SECRET
ADMIN_PASSWORD='choose-a-strong-one' SESSION_SECRET=$(openssl rand -hex 32) npm start
# open http://localhost:3000 and sign in as the admin
```

If `ADMIN_PASSWORD` is empty on first start, a one-time password is printed in the log and must be changed at first sign-in.
Data goes to SQLite at `./data/labplaybook.sqlite` unless `DATABASE_URL` is set.

## Deploy on Render

1. Push this folder to a GitHub repository.
2. In Render: **New > Blueprint**, pick the repository. `render.yaml` creates the web service and a PostgreSQL database.
3. Enter `ADMIN_PASSWORD` when Render asks. `SESSION_SECRET` is generated for you.
4. Open the service URL and sign in as the admin.

Render's free web service sleeps when idle and its disk is wiped on deploy, which is why the Blueprint uses PostgreSQL.
Free Render databases expire after a trial period, so pick a paid database plan for long-term use.

## Self-host with Docker

```bash
cp .env.example .env    # set ADMIN_PASSWORD and SESSION_SECRET
docker compose up -d --build        # SQLite in a named volume
# or with PostgreSQL:
#   set DATABASE_URL=postgres://labplaybook:labplaybook@db:5432/labplaybook in .env
#   docker compose --profile postgres up -d --build
```

Put it behind HTTPS (for example Caddy or nginx) and set `SECURE_COOKIES=true`.

## Keep the database in Cloudflare R2

A container's disk can disappear on a redeploy. With R2 configured, the app keeps `labplaybook.sqlite` in a bucket:

- **When the container starts** it downloads the file from R2 before opening the database.
- **After every change** (a few seconds later, so a burst of edits is one upload) and **on shutdown** it uploads a
  consistent snapshot back to R2.

Set-up:

1. In the Cloudflare dashboard: **R2 > Create bucket** (for example `lab-playbook`).
2. **R2 > Manage R2 API Tokens > Create API token**, permission **Object Read & Write**, limited to that bucket.
   Copy the **Access Key ID** and **Secret Access Key**. Your **Account ID** is shown on the R2 overview page.
3. Put them in `.env` and restart:

```bash
R2_ACCOUNT_ID=<account id>
R2_BUCKET=lab-playbook
R2_ACCESS_KEY_ID=<access key id>
R2_SECRET_ACCESS_KEY=<secret access key>
```

The first start uploads the current database. The admin's **Backup** page shows what happened at start-up, the time of
the last upload and any error, and has an **Upload to R2 now** button.

Rules the app follows, so a backup is never lost by accident:

- R2 has a backup and there is no local file (fresh container): the backup is downloaded.
- Both exist: the backup is downloaded, unless the local file changed *after* the backup was saved (for example an
  upload failed before a crash). Then the local file is kept and uploaded.
- R2 cannot be reached and there is no local file: the app **refuses to start** rather than begin with an empty
  database and overwrite the backup later. With a local file it starts on that and keeps retrying the upload.
- A failed upload is retried every minute and shown on the Backup page.

Notes: run **one** container per bucket object (two would overwrite each other). The `labplaybook-data` volume in
`docker-compose.yml` is now optional; keeping it only adds a second copy. Turn on **object versioning or a lifecycle
rule** in R2 if you want older copies as well. R2 backup applies to SQLite only; it is ignored when `DATABASE_URL` is set.

## Export and import the database by hand

Sign in as the admin and open **Backup**:

- **Download database** gives one `labplaybook-<date>-<time>.sqlite` file with everything (users, techniques,
  templates). It contains password hashes, so keep it private.
- **Import and replace** takes such a file and replaces all data on the server. The file is checked first
  (SQLite integrity check, and it must contain the Lab Playbook tables). The previous database is kept in the data
  folder as `labplaybook.sqlite.before-import` and is put back automatically if the new one cannot be started.
  After an import everyone signs in again; the address in `ADMIN_EMAIL` is always the admin, with the password stored
  in the imported file (if the file has no such account, one is created from `ADMIN_PASSWORD`, or a one-time
  password is printed in the log). With R2 on, the imported database is uploaded straight away.

The same is available over HTTP for scripts (admin session cookie and the `X-Requested-With: LabPlaybook` header):
`GET /api/admin/database/export`, `POST /api/admin/database/import` (body = the file), `POST /api/admin/database/sync`.

## Self-service accounts for @acloud.asia

When email sending is configured (an email API or SMTP, see below) and `APP_URL` is known, the sign-in page shows **Create an account** and
**Forgot your password?**

- **Create an account**: the person enters their `@acloud.asia` address and receives a one-time link. Opening it lets
  them choose a password; the account is created as a **viewer**. The admin can raise the role on the Users page.
- **Forgot your password?**: same idea, the link lets them choose a new password and signs out their other sessions.
- Links work once and expire after `LINK_VALID_MINUTES` (60 by default). Only a hash of the link is stored.
- Because the link goes to the mailbox, nobody can claim or reset an address they do not own. The page always answers
  "if that address can use this service, an email is on its way", so it does not reveal who has an account.
- Limits: 3 emails per address and 20 per IP in 15 minutes.
- Self-service never applies to the admin account, to disabled accounts, or to addresses outside `SIGNUP_DOMAINS`.
  To keep someone out, **disable** the account instead of deleting it (a deleted address can sign up again).
- Change the allowed domains with `SIGNUP_DOMAINS=acloud.asia,example.org`, or set it empty to turn the feature off.

```bash
SIGNUP_DOMAINS=acloud.asia
APP_URL=https://playbook.example.com
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=no-reply@acloud.asia
SMTP_PASS=<password or app password>
SMTP_FROM=Lab Playbook <no-reply@acloud.asia>
```

### Sending through an email API (Render free plan)

Render's free web services block the SMTP ports, so use a provider's HTTPS API instead. Supported:
`brevo`, `resend`, `sendgrid`.

```bash
MAIL_PROVIDER=brevo
MAIL_API_KEY=<API key from the provider>
MAIL_FROM=Lab Playbook <sender-you-verified@example.com>
APP_URL=https://<your-service>.onrender.com   # optional on Render
```

The sender in `MAIL_FROM` must be verified with the provider (a single sender address or a whole domain).
When `MAIL_PROVIDER` and `MAIL_API_KEY` are set, the `SMTP_*` settings are ignored.

### Sending through SMTP

Any SMTP service works (port 587 with STARTTLS or 465 with TLS). If an email does not arrive, look for `[mail]` lines
in the container log.

## Configuration

| Variable | Purpose |
| --- | --- |
| `ADMIN_EMAIL` | The single admin account. |
| `ADMIN_PASSWORD` | Admin password used when the account is first created. |
| `ADMIN_PASSWORD_RESET` | `true` resets the admin password to `ADMIN_PASSWORD` at start-up (remove afterwards). |
| `SESSION_SECRET` | Signs sign-in cookies. Set a long random value. |
| `DATABASE_URL` | PostgreSQL connection string. Empty means SQLite. |
| `SQLITE_PATH` | SQLite file location. |
| `SEED_SAMPLE_TECHNIQUES` | `false` to start with an empty library (the 5 samples are labelled SAMPLE). |
| `SECURE_COOKIES` | `true` when served over HTTPS (on by default on Render). |
| `APP_NAME`, `PORT` | Display name and port. |
| `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Turn on the R2 backup of the SQLite file. |
| `R2_OBJECT_KEY` | Object name in the bucket (default `labplaybook.sqlite`). |
| `R2_SYNC_DELAY_SECONDS` | Wait after a change before uploading (default 5). |
| `R2_ENDPOINT` | Full S3 endpoint, only for jurisdiction-specific buckets. |
| `IMPORT_MAX_MB` | Largest database file the admin can import (default 200). |
| `SIGNUP_DOMAINS` | Email domains that can self-register as viewers and self-reset (default `acloud.asia`; empty = off). |
| `APP_URL` | Public address of the app, used in emailed links. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Mail server for the links. |
| `MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM` | Send the links through Brevo, Resend or SendGrid's HTTPS API instead of SMTP. |
| `LINK_VALID_MINUTES` | Lifetime of an emailed link (default 60). |

Platforms are listed in `src/config.js` if you want to add more.

## Ordering rule

Sections follow the Enterprise matrix tactic order (Reconnaissance, Resource Development, Initial Access, Execution,
Persistence, Privilege Escalation, Stealth, Defense Impairment, Credential Access, Discovery, Lateral Movement,
Collection, Command and Control, Exfiltration, Impact in v20.1). Inside a tactic, techniques follow the matrix column
top to bottom (ATT&CK lists parent techniques alphabetically, each followed by its sub-techniques). Techniques with no
ATT&CK ID come last in their tactic, then by title.

## Updating ATT&CK

The app needs `src/data/attack-enterprise.json`. If that file is not in the source, the Docker and Render builds
create it automatically (`npm run ensure:data` downloads MITRE's latest Enterprise bundle; set `ATTACK_VERSION`,
for example `17.1`, to pin a release). To build or refresh it by hand:

```bash
curl -L -o /tmp/enterprise-attack.json https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json
npm run build:attack -- /tmp/enterprise-attack.json
```

MITRE ATT&CK® is a registered trademark of The MITRE Corporation. This project is not affiliated with MITRE or CISA.
