---
name: lab-playbook-technique-js
description: >-
  Writes Lab Playbook technique entries in JavaScript format (objects for
  src/data/sample-techniques.js) from a plain-language description of a lab exercise. Use when
  the user asks to "create a technique in js format", "write a Lab Playbook technique for
  <T-ID or behaviour>", "turn this description into a technique entry", "add a sample
  technique", or "generate techniques for sample-techniques.js". Do NOT use for editing the
  Lab Playbook app code, building a whole playbook HTML, or writing detection rules/KQL on
  their own.
metadata:
  category: writing
  icon: Code
---

# Lab Playbook technique writer (JS format)

Turns a plain-language description of one or more student security-lab exercises into technique
objects for the Lab Playbook app, in exactly the format of `src/data/sample-techniques.js` (a
CommonJS module exporting an array of technique objects, ordered by the MITRE ATT&CK Enterprise
matrix in the app).

## When to Use
- "Create a technique in js format: students list scheduled tasks on Windows…"
- "Write a Lab Playbook technique for T1053.005"
- "Turn this description into a technique entry"
- "Add a sample technique for Linux cron persistence"
- "Generate techniques for sample-techniques.js" (several at once)

## When NOT to Use
- Changing the Lab Playbook app code (routes, database, UI, seeding logic) — handle as normal coding work.
- Building or exporting a whole playbook (HTML/PDF) — that is the app's job.
- Writing stand-alone detection rules, KQL or Sigma — this skill only writes the `detection` text inside a technique.
- Real attacks on systems the user does not own — refuse (see Safety).

## Output format

A technique is a JS object with **exactly these fields, in this order** (no other fields):

| # | Field | Type and rules |
|---|-------|----------------|
| 1 | `title` | string, max 200. Short imperative phrase. No "SAMPLE" prefix (the app adds the SAMPLE label). |
| 2 | `attack_id` | string matching `^T\d{4}(\.\d{3})?$` (e.g. `T1059`, `T1059.001`), or `null` if none fits. |
| 3 | `tactic` | ATT&CK Enterprise tactic shortname, lowercase kebab-case: `reconnaissance`, `resource-development`, `initial-access`, `execution`, `persistence`, `privilege-escalation`, `defense-evasion`, `credential-access`, `discovery`, `lateral-movement`, `collection`, `command-and-control`, `exfiltration`, `impact`. Must be a tactic the technique actually belongs to. If the user names a tactic shortname (their app may run a newer ATT&CK release with renamed tactics), use theirs verbatim. |
| 4 | `platforms` | non-empty array; values only from `'Windows'`, `'Linux'`, `'macOS'`, `'Entra ID'`, `'AWS'`. |
| 5 | `difficulty` | `'Beginner'`, `'Intermediate'` or `'Advanced'`. |
| 6 | `est_minutes` | integer 0-10000, or `null`. |
| 7 | `summary` | string, max 2000. One sentence, plain text. |
| 8 | `objective` | string, max 10000. What the student will achieve. |
| 9 | `prerequisites` | string, max 10000. Markdown bullet list joined with `\n`. |
| 10 | `steps` | array (max 100) of `{ title, body, command }`, all strings. `title` max 300; `body` and `command` max 20000. `body` may be `''`. `command` is ONE copyable command, `''` if the step has none. |
| 11 | `verification` | string, max 10000. The result the student should see. |
| 12 | `detection` | string, max 10000. Defender's view: logs, event IDs, fields, and what makes it suspicious. |
| 13 | `cleanup` | string, max 10000. How to undo every change, or say nothing needs cleaning up. |
| 14 | `references` | array of URL strings (max 50, each max 1000). Always include the ATT&CK page: `https://attack.mitre.org/techniques/T1234/` or `https://attack.mitre.org/techniques/T1234/005/` for a sub-technique. |

Text fields accept simple Markdown: bold, inline code in backticks, bullet lists, links.

### File vs. single object
- **Several techniques, or "a file"** — wrap them as a full module:
  ```js
  'use strict';
  module.exports = [
    { ... },
    { ... }
  ];
  ```
- **One technique to add to an existing file** — output only the object, and say: paste it inside the
  `module.exports = [ ... ]` array, separated from its neighbours by a comma.

### JS style rules
- Single-quoted strings; escape `'` as `\'` and every backslash as `\\` (Windows paths: `C:\\Users\\Public\\marker.txt`).
- Line breaks inside strings as `\n`, never a raw newline.
- 2-space indentation; no comments inside objects; no trailing extra fields.
- Never add `id`, `is_sample` or `created_by` — the app sets those.

## Workflow

1. **Extract** from the description: the behaviour, target platform(s), ATT&CK ID (if given), difficulty,
   duration, and any tools or commands mentioned. Several behaviours → one object each.
2. **Map to ATT&CK.** If no ID is given, pick the best-fitting technique or sub-technique and a tactic it
   belongs to, and state the choice so the user can correct it. Never invent an ID: if unsure, set
   `attack_id: null`, still pick the tactic, and flag it.
3. **Fill gaps with defaults** instead of asking:
   - `difficulty`: `'Beginner'` unless the steps need admin/root rights or more than one host.
   - `est_minutes`: about 5 per step, rounded to the nearest 5 (use the user's figure when given).
   - 3-6 steps.
   Ask one question only when the behaviour or the platform cannot be inferred at all.
4. **Write the steps** so a student can follow them alone: imperative `title`, one short explanatory `body`,
   one command in `command`.
5. **Always write `detection` and `cleanup`.** Cleanup must reverse every change the steps made (delete
   created tasks, files, users, registry keys, services, cron entries).
6. **Validate before answering** — check:
   - field names and order exactly as in the table; no extra fields
   - length limits; `platforms` and `difficulty` values from the allowed lists
   - `attack_id` matches `^T\d{4}(\.\d{3})?$` or is `null`; the tactic fits the technique
   - quotes, backslashes and `\n` escaped correctly
   - the snippet parses as JavaScript. If a code tool is available, save it to a scratch file and run
     `node -e "const t=require('./scratch.js'); console.log(Array.isArray(t)?t.length:1)"` (wrap a single
     object as `module.exports = [ ... ]` for the check); otherwise re-read every string for quoting errors.
7. **Answer** with the code block, then a short note:
   - chosen ATT&CK ID and tactic, and any assumption made (difficulty, minutes, platform)
   - where it goes: `src/data/sample-techniques.js`. The app loads that file at start-up only when the
     technique library is empty and `SEED_SAMPLE_TECHNIQUES` is true.

## Safety

Techniques are for an isolated training lab the student is authorised to use.
- Commands must be harmless demonstrations: read-only discovery, benign markers (write a text file),
  creating then removing a test task, user or key.
- No real malware, no destructive commands (wiping, encrypting, disabling security tools on real hosts), no
  credential theft from real systems, no targeting of third-party or production systems, no working exploit
  code for unpatched vulnerabilities.
- If the description asks for something destructive or dangerous, write a safe simulated equivalent (e.g.
  ransomware → rename copies of dummy files in a lab folder) and say in the note that it was simulated.

## Example

**Input:** "A Linux lab where students check what they can run with sudo and see the sudo password cache,
intermediate, about 20 minutes."

**Output:**
```js
{
  title: 'Check and use sudo rights',
  attack_id: 'T1548.003',
  tactic: 'privilege-escalation',
  platforms: ['Linux'],
  difficulty: 'Intermediate',
  est_minutes: 20,
  summary: 'See what a user may run through sudo and how the sudo timestamp cache lets later commands run without a password.',
  objective: 'List your sudo rights, run one command as root, and observe that a second command inside the cache window is not asked for a password.',
  prerequisites: '- A Linux lab host\n- A lab user that is allowed to use sudo and whose password you know',
  steps: [
    { title: 'List your sudo rights', body: 'Entries marked `NOPASSWD` never ask for a password.', command: 'sudo -l' },
    { title: 'Run a command as root', body: 'You are asked for your password the first time.', command: 'sudo id' },
    { title: 'Run a second command', body: 'Inside the cache window (15 minutes by default) no password is asked.', command: 'sudo whoami' },
    { title: 'Drop the cached credential', body: 'After this, the next sudo command asks for the password again.', command: 'sudo -k' }
  ],
  verification: '`sudo id` prints `uid=0(root)`. The second command runs without a prompt, and after `sudo -k` the prompt is back.',
  detection: 'Every sudo run is written to `/var/log/auth.log` (Debian/Ubuntu) or `/var/log/secure` (RHEL) with the user, terminal, working directory and command. Watch for `sudo -l` from service accounts and for changes to `/etc/sudoers` or `/etc/sudoers.d/`.',
  cleanup: 'Run `sudo -k` to clear the cached credential. Nothing else was changed.',
  references: ['https://attack.mitre.org/techniques/T1548/003/']
}
```

**Note to user:** ATT&CK T1548.003 (Sudo and Sudo Caching), tactic `privilege-escalation`. Paste the object
into the array in `src/data/sample-techniques.js`.

## Guardrails
- Never output fields outside the 14 listed, and never change their order.
- Never invent an ATT&CK ID; use `null` and flag it when unsure.
- Never present a snippet that has not passed the validation checklist.
- Never write harmful or destructive commands; simulate safely instead.
- Do not edit the user's repository files unless asked; by default return the code in the answer.
