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

Platforms are listed in `src/config.js` if you want to add more.

## Ordering rule

Sections follow the Enterprise matrix tactic order (Reconnaissance, Resource Development, Initial Access, Execution,
Persistence, Privilege Escalation, Stealth, Defense Impairment, Credential Access, Discovery, Lateral Movement,
Collection, Command and Control, Exfiltration, Impact in v20.1). Inside a tactic, techniques follow the matrix column
top to bottom (ATT&CK lists parent techniques alphabetically, each followed by its sub-techniques). Techniques with no
ATT&CK ID come last in their tactic, then by title.

## Updating ATT&CK

```bash
curl -L -o /tmp/enterprise-attack.json https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json
npm run build:attack -- /tmp/enterprise-attack.json
```

MITRE ATT&CK® is a registered trademark of The MITRE Corporation. This project is not affiliated with MITRE or CISA.
