'use strict';
// Edgecution | Independent, evidence-only Lab Playbook exercises for Windows incident analysis.
// Incident source: Zscaler ThreatLabz, 23 June 2026; source section and ATT&CK page appear in each entry.
// All case labels, log excerpts, times, benign controls and process identities in the exercises are fictional.
// The IDs are analyst mappings of behavior, not a matrix published by Zscaler. Tactics are current Enterprise names.
// The batch, PowerShell and AutoHotkey routes are alternatives, not successive requirements.
// Evidence limits: no victim encryption, confirmed credential theft, browser vulnerability or elevated token established.
// The registry value is supporting evidence for concealed configuration; storing it does not prove security controls were disabled.
// Tab/keyword features were assessed as a likely decoy; no victim browsing surveillance is claimed.
// Import alongside other CommonJS technique arrays; do not concatenate whole module.exports statements.
// Seeding is opt-in for an empty techniques table; this module does not write to the database or modify the app.

module.exports = [
  {
    title: 'Verify a Teams help-desk contact',
    attack_id: 'T1566.003',
    tactic: 'initial-access',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'ThreatLabz describes a Teams contact posing as IT and directing the recipient to an imitation update site.',
    objective: 'Decide whether to escalate a chat as suspected phishing without relying on the sender’s display name.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Spearphishing via Service.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Chat M14 | external sender, display name IT Desk | asks user to update mail filtering | no support ticket\n- **B**: Chat M22 | same display name, approved support identity | ticket SR-42 opened by recipient\n- **C**: URL audit | recipient of M14 visited a destination absent from the approved support list\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Chat M14 | external sender, display name IT Desk | asks user to update mail filtering | no support ticket\', \'B: Chat M22 | same display name, approved support identity | ticket SR-42 opened by recipient\', \'C: URL audit | recipient of M14 visited a destination absent from the approved support list\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Both senders claim to be IT. Identify the thread to escalate and give two facts that distinguish it from the other thread.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Name the message and identity fields to preserve. State whether the link visit proves any code ran.',
        command: ''
      }
    ],
    verification: 'Escalate M14: the support identity is unverified and the destination is unapproved. M22 has an independently linked ticket. A visit alone is not execution.',
    detection: 'Join collaboration message metadata (sender tenant and immutable ID, recipient, time, URL) to web activity and the help-desk record. External support partners are a benign control.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1566/003/'
    ]
  },
  {
    title: 'Assess a fake Microsoft 365 password prompt',
    attack_id: 'T1056.003',
    tactic: 'credential-access',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The imitation update portal requested a Microsoft 365 password; the report does not establish that a specific victim submitted one.',
    objective: 'Separate an attempted credential lure from evidence of credential disclosure.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment / Table 1. ATT&CK mapping: Web Portal Capture.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Page R3 | title Mail Update | origin outside approved identity service | password field present\n- **B**: Page R8 | approved identity service | normal sign-in redirect | password field present\n- **C**: R3 proxy record | GET only | submission telemetry unavailable\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Page R3 | title Mail Update | origin outside approved identity service | password field present\', \'B: Page R8 | approved identity service | normal sign-in redirect | password field present\', \'C: R3 proxy record | GET only | submission telemetry unavailable\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which page warrants investigation? Compare the origin and the purpose of the form, not the presence of a password field alone.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'List a privacy-preserving way to determine possible submission. Do not request form values or open the site.',
        command: ''
      }
    ],
    verification: 'R3 solicits credentials at an unapproved origin. Mark exposure unknown. R8 is consistent with the normal identity flow. A GET is not evidence that credentials were received.',
    detection: 'Correlate browser navigation and form-submit metadata, if collected, with user reports and subsequent identity sign-in anomalies. Do not log passwords or infer theft from a later sign-in alone.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1056/003/'
    ]
  },
  {
    title: 'Distinguish a copied prompt from execution',
    attack_id: 'T1204.004',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The fake verification page offered clipboard-based setup routes using batch or PowerShell text.',
    objective: 'Distinguish clipboard population, user action and endpoint execution.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment / Table 1. ATT&CK mapping: Malicious Copy and Paste.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Session L4 | user reports copying proposed fix | no endpoint coverage for that minute\n- **B**: Session L9 | user reports pasting proposed fix | interactive shell starts, then writes a new artifact\n- **C**: Session L6 | approved help page copied a ticket number | no shell event expected\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Session L4 | user reports copying proposed fix | no endpoint coverage for that minute\', \'B: Session L9 | user reports pasting proposed fix | interactive shell starts, then writes a new artifact\', \'C: Session L6 | approved help page copied a ticket number | no shell event expected\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Assign a confidence level to execution in each session. Identify where missing data prevents a conclusion.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Choose a time-aligned endpoint record to request. Explain why a browser need not be the direct parent of a manually opened shell.',
        command: ''
      }
    ],
    verification: 'L9 has corroborating execution evidence. L4 confirms copying only and has a telemetry gap. L6 is a benign copy action. Do not claim every visitor ran a command.',
    detection: 'Compare the user report, page visit, logon session and interactive interpreter start. Clipboard contents are neither required nor appropriate for broad collection.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1204/004/'
    ]
  },
  {
    title: 'Tell a downloaded script from a launched one',
    attack_id: 'T1204.002',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The report describes an alternative route that depends on a user running a downloaded AutoHotkey script.',
    objective: 'Determine whether the user launched a file, rather than merely receiving it.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment / Table 1. ATT&CK mapping: Malicious File.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Device W4 | download completed | script object F2 | process coverage unavailable\n- **B**: Device W6 | downloaded script F7 | user-open event F7 | interpreter reads F7\n- **C**: Device W8 | viewer opens a help PDF | source is approved help portal\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Device W4 | download completed | script object F2 | process coverage unavailable\', \'B: Device W6 | downloaded script F7 | user-open event F7 | interpreter reads F7\', \'C: Device W8 | viewer opens a help PDF | source is approved help portal\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which record supports user execution of the downloaded script? What can you conclude on W4?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Describe how you would match the file seen by the browser to the file seen by the interpreter, despite a possible rename.',
        command: ''
      }
    ],
    verification: 'W6 has a user-open and interpreter read for the same object. W4 shows delivery only. The PDF on W8 is a control for ordinary downloads.',
    detection: 'Correlate browser download history, file identity or hash, user-open telemetry and interpreter process starts. Do not treat every download as execution.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1204/002/'
    ]
  },
  {
    title: 'Check what a signed AutoHotkey runtime interpreted',
    attack_id: 'T1059.010',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The lure paired a legitimate AutoHotkey executable with a separate obfuscated script.',
    objective: 'Explain why a trusted interpreter signature does not establish the provenance of the script it runs.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment / Table 1. ATT&CK mapping: AutoHotKey & AutoIT.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Process P7 | signed AutoHotkey | input H7 from recent browser download | no owner\n- **B**: Process P8 | same signed interpreter | input H8 from managed accessibility package\n- **C**: Change register | H8 approved for key remapping; no record for H7\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Process P7 | signed AutoHotkey | input H7 from recent browser download | no owner\', \'B: Process P8 | same signed interpreter | input H8 from managed accessibility package\', \'C: Change register | H8 approved for key remapping; no record for H7\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Compare the two script inputs. Which process warrants investigation, even though its executable signature is valid?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Specify what to collect about H7 and what accessibility use case a detection should avoid flagging.',
        command: ''
      }
    ],
    verification: 'P7 is the candidate. H7 is recently downloaded and unowned; H8 is an approved accessibility script. The runtime signature applies to neither script.',
    detection: 'Use endpoint process and file events to link interpreter, script identity, download source, user and follow-on writes. Baseline approved scripts by identity rather than allowlisting the interpreter.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1059/010/'
    ]
  },
  {
    title: 'Attribute a batch wrapper to its caller',
    attack_id: 'T1059.003',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'ThreatLabz describes both a batch setup option and a batch wrapper used by the browser’s native host.',
    objective: 'Distinguish browser-associated batch activity from an authorized administration job.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Windows Command Shell.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Tree K2 | Edge lineage > command shell > Python | user profile | no deployment ticket\n- **B**: Tree K1 | management agent > command shell | inventory job | approved package\n- **C**: Tree K3 | command shell image present on disk | no execution event\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Tree K2 | Edge lineage > command shell > Python | user profile | no deployment ticket\', \'B: Tree K1 | management agent > command shell | inventory job | approved package\', \'C: Tree K3 | command shell image present on disk | no execution event\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which tree contains execution consistent with a native-host wrapper? Which record is not process evidence at all?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Identify what would link the wrapper to the particular browser helper rather than to an unrelated shell.',
        command: ''
      }
    ],
    verification: 'K2 warrants follow-up, K1 has a management owner, and K3 proves presence only. K2 by itself does not identify a malware family.',
    detection: 'Build the endpoint process tree using stable process identifiers, parent and child images, script path and session. Verify the helper against the browser’s native-host inventory.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1059/003/'
    ]
  },
  {
    title: 'Separate a PowerShell setup option from an executed script',
    attack_id: 'T1059.001',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'PowerShell appears both as an offered deployment route and as a command type supported by the backdoor.',
    objective: 'Decide when a record supports PowerShell execution and when it only describes capability.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment / Table 1; Edgecution browser extension / Table 3. ATT&CK mapping: PowerShell.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Case Q2 | static command inventory lists PowerShell | no endpoint event\n- **B**: Case Q4 | PowerShell process and script-block record share device, time and user session | user reported a fake update\n- **C**: Case Q5 | signed management job | recurring approved maintenance window\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Case Q2 | static command inventory lists PowerShell | no endpoint event\', \'B: Case Q4 | PowerShell process and script-block record share device, time and user session | user reported a fake update\', \'C: Case Q5 | signed management job | recurring approved maintenance window\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which case supports actual execution? Decide what you can say about Q2 without a runtime artifact.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Specify a follow-up check that distinguishes a manually launched setup script from backdoor-mediated execution.',
        command: ''
      }
    ],
    verification: 'Q4 supports execution in the synthetic case. Q2 supports capability only. Parent lineage and script provenance are needed before attributing the route.',
    detection: 'Correlate process creation with PowerShell Operational event 4104 where script-block logging is available. Compare the parent, user, script identity and management schedule.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1059/001/'
    ]
  },
  {
    title: 'Connect a scheduled task to the Edge process it launched',
    attack_id: 'T1053.005',
    tactic: 'persistence',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'The setup logic creates a Windows scheduled task to start a separate Edge session.',
    objective: 'Show that a task both existed and actually started a browser.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Scheduled Task.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Task J2 | registered by a user | action category: browser | no approved owner\n- **B**: Scheduler history | J2 action started 09:14 | endpoint process Edge at 09:14 under same user\n- **C**: Task J1 | managed updater | approved publisher and deployment record\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Task J2 | registered by a user | action category: browser | no approved owner\', \'B: Scheduler history | J2 action started 09:14 | endpoint process Edge at 09:14 under same user\', \'C: Task J1 | managed updater | approved publisher and deployment record\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Identify the task to investigate. Which records distinguish task registration from actual launch?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'List the stored task identity, run-as principal and process identifiers to preserve before containment.',
        command: ''
      }
    ],
    verification: 'J2 has registration and a matching action start; J1 is a managed control. Neither the task name nor registration alone demonstrates a successful run or privilege escalation.',
    detection: 'Correlate task creation or updates with Scheduler Operational action history and endpoint process creation. Preserve the task definition rather than trusting its display name.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1053/005/'
    ]
  },
  {
    title: 'Find an extension missing from the normal Edge profile',
    attack_id: 'T1176.001',
    tactic: 'persistence',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'The analyzed extension ran in a separate headless Edge profile, so the normal profile’s extension list was an incomplete inventory.',
    objective: 'Reconcile browser process, profile and extension inventories without loading an extension.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution browser extension. ATT&CK mapping: Browser Extensions.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Default profile | extension E1 | managed store | approved owner\n- **B**: Process B2 | Edge, alternate profile P2 | locally loaded extension E9 | no matching policy\n- **C**: Inventory | E9 not listed in default profile | user reports no visible extension\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Default profile | extension E1 | managed store | approved owner\', \'B: Process B2 | Edge, alternate profile P2 | locally loaded extension E9 | no matching policy\', \'C: Inventory | E9 not listed in default profile | user reports no visible extension\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which profile and extension should the responder preserve? Explain why the user’s observation does not contradict the process record.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Identify two checks that distinguish an approved alternate-profile extension from this case.',
        command: ''
      }
    ],
    verification: 'Preserve P2 and E9. The default profile tells you nothing about what B2 loaded. Check package origin, allowlist and administrative owner before attribution.',
    detection: 'Join per-profile extension inventory and launch provenance to browser policy, native-host registration and outbound activity. A friendly display name is not an identifier.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1176/001/'
    ]
  },
  {
    title: 'Trace the Edge-to-native-host boundary',
    attack_id: 'T1559',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'Edgecution relayed requests to a native Python component through the browser’s native messaging feature.',
    objective: 'Attribute a browser-to-host handoff without treating it as proof of a sandbox vulnerability or OS elevation.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution browser extension. ATT&CK mapping: Inter-Process Communication.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Extension E9 | associated native host H4 | H4 starts a short-lived Python child under user U2\n- **B**: Extension E1 | H1 is approved password-manager helper | owner and signer match baseline\n- **C**: Token inventory | browser and H4 child run as U2 | no elevated token observed\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Extension E9 | associated native host H4 | H4 starts a short-lived Python child under user U2\', \'B: Extension E1 | H1 is approved password-manager helper | owner and signer match baseline\', \'C: Token inventory | browser and H4 child run as U2 | no elevated token observed\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which pairing warrants investigation? Draw the boundary between the browser extension and the OS process.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Name two artifacts that establish the pairing. Decide whether this evidence supports a privilege-escalation finding.',
        command: ''
      }
    ],
    verification: 'E9/H4 is the unapproved pairing. Native messaging explains host-side actions under U2; no elevated token or browser vulnerability is shown. E1/H1 is the benign control.',
    detection: 'Compare allowed extension IDs and native-host inventory with process lineage, script location and execution identity. Native messaging also serves legitimate products; match the specific pair.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1559/'
    ]
  },
  {
    title: 'Identify the interpreter behind browser-associated host activity',
    attack_id: 'T1059.006',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'ThreatLabz found that the native component starts a new Python process to service a supported request.',
    objective: 'Use process ancestry and runtime location to distinguish an embedded interpreter from routine developer activity.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution Python-based backdoor. ATT&CK mapping: Python.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: R1 | browser-helper lineage | private embedded Python | short-lived children in separate process lifetimes\n- **B**: R2 | IDE lineage | managed Python installation | repository has a named owner\n- **C**: R3 | static inventory only | Python runtime shipped with a desktop product\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: R1 | browser-helper lineage | private embedded Python | short-lived children in separate process lifetimes\', \'B: R2 | IDE lineage | managed Python installation | repository has a named owner\', \'C: R3 | static inventory only | Python runtime shipped with a desktop product\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which case supports browser-associated Python execution? Which only establishes that Python is installed?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Choose an artifact needed to determine what the interpreter did beyond starting. Do not infer the command from process lifetime.',
        command: ''
      }
    ],
    verification: 'R1 supports execution in the browser-helper lineage. R2 is consistent with development; R3 is inventory only. None of the three proves arbitrary code was issued by an operator.',
    detection: 'Correlate interpreter path and hash, parent process identity, start and stop times, and file or network activity for each short-lived process. Baseline packaged Python applications.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1059/006/'
    ]
  },
  {
    title: 'Assess a password-protected package presented as an update',
    attack_id: 'T1027.013',
    tactic: 'stealth',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The purported update included an encrypted archive whose on-disk signature did not match a normal ZIP file.',
    objective: 'Distinguish concealment of a delivered package from ransomware encryption of a victim’s files.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Encrypted/Encoded File.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Sample F4 | claimed update | encrypted archive identified in analyst report | no release signature or change ticket\n- **B**: Sample F5 | encrypted support bundle | uploaded under a known support ticket\n- **C**: Endpoint summary | no evidence of mass writes to user documents\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Sample F4 | claimed update | encrypted archive identified in analyst report | no release signature or change ticket\', \'B: Sample F5 | encrypted support bundle | uploaded under a known support ticket\', \'C: Endpoint summary | no evidence of mass writes to user documents\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Choose the object to investigate. Is encryption in this case evidence of impact on the victim’s documents?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Name the file metadata and source records to preserve without repairing, decrypting or running the sample.',
        command: ''
      }
    ],
    verification: 'F4 is a suspect delivery artifact; F5 has a documented purpose. The file’s encryption supports concealment, not Data Encrypted for Impact.',
    detection: 'Use download provenance, content identification, signer information and change records. An encrypted file or a type mismatch alone is insufficient to identify malware.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1027/013/'
    ]
  },
  {
    title: 'Recognize unpacking from file lineage',
    attack_id: 'T1140',
    tactic: 'stealth',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'The reported setup logic reconstructed the packaged archive and extracted components onto the host.',
    objective: 'Determine which evidence supports unpacking rather than simple receipt of an archive.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Deobfuscate/Decode Files or Information.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Object X4 | download recorded | no later reads or writes visible\n- **B**: Object X8 | process reads delivered container | writes extension resources and an interpreter bundle to a user profile\n- **C**: Object X9 | approved installer | writes expected vendor files during a change window\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Object X4 | download recorded | no later reads or writes visible\', \'B: Object X8 | process reads delivered container | writes extension resources and an interpreter bundle to a user profile\', \'C: Object X9 | approved installer | writes expected vendor files during a change window\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which record best supports local unpacking? Distinguish the raw observation from the analyst’s inference.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Specify the process and file identifiers needed to support a before-and-after reconstruction without opening the package.',
        command: ''
      }
    ],
    verification: 'X8 supports unpacking by correlation: a common reader/writer links the container to the new components. X4 is only delivery; X9 illustrates a normal installer pattern.',
    detection: 'Join file reads and creations by process identity, timing and destination. Treat a short burst of extracted files as a lead and check expected install paths and publisher.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1140/'
    ]
  },
  {
    title: 'Triage a headless Edge session without flagging browser tests',
    attack_id: 'T1564.003',
    tactic: 'stealth',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'The extension ran in Edge without a visible browser window.',
    objective: 'Distinguish an unexplained invisible browser session from authorized headless automation.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Initial access & malware deployment. ATT&CK mapping: Hidden Window.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Session V1 | CI worker | headless Edge | scheduled QA owner | managed profile\n- **B**: Session V2 | employee endpoint | headless Edge | alternate profile | unapproved extension\n- **C**: User observation | no browser window visible for either session\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Session V1 | CI worker | headless Edge | scheduled QA owner | managed profile\', \'B: Session V2 | employee endpoint | headless Edge | alternate profile | unapproved extension\', \'C: User observation | no browser window visible for either session\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Identify the stronger lead. Why does the lack of a visible window fail to distinguish the two?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Write a rule condition that would retain V2 while excluding the documented QA job, without exempting all headless browsers.',
        command: ''
      }
    ],
    verification: 'V2 combines a workstation context, a separate profile and an unapproved extension. Headless mode on its own matches both cases.',
    detection: 'Correlate browser launch mode, profile path, initiator and loaded extension identity with host role and automation ownership. Preserve exceptions at the job level.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1564/003/'
    ]
  },
  {
    title: 'Explain a missing connection-configuration file',
    attack_id: 'T1070.004',
    tactic: 'stealth',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'The analyzed code removes a local connection-configuration file after retaining the destination in browser storage.',
    objective: 'Distinguish deletion from absence and decide where corroborating evidence may remain.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution Python-based backdoor / Table 4. ATT&CK mapping: File Deletion.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Device D3 | config object C4 created then deleted | deleting process belongs to browser-helper lineage\n- **B**: Device D3 | browser storage metadata updated just before deletion | same profile\n- **C**: Device D9 | config path missing at collection time | no prior file inventory\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Device D3 | config object C4 created then deleted | deleting process belongs to browser-helper lineage\', \'B: Device D3 | browser storage metadata updated just before deletion | same profile\', \'C: Device D9 | config path missing at collection time | no prior file inventory\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which case supports deletion, and which only supports absence? Order the two D3 events.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Identify additional evidence to preserve before ordinary profile cleanup. Do not recover or contact a live destination.',
        command: ''
      }
    ],
    verification: 'D3 shows an actual deletion and a prior storage change. D9 cannot show that a file ever existed. Timing alone does not establish what value was stored.',
    detection: 'Pivot on endpoint file-deletion history, process identity, browser storage artifacts and historical network records. Routine cache cleanup is a competing explanation.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1070/004/'
    ]
  },
  {
    title: 'Recognize a host inventory capability',
    attack_id: 'T1082',
    tactic: 'discovery',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'ThreatLabz identified a backdoor capability to return system information; a supported command is not a victim execution log.',
    objective: 'Separate what a component can collect from what a particular endpoint actually returned.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution browser extension / Table 3. ATT&CK mapping: System Information Discovery.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Static analysis | supported operation: host summary | no execution trace\n- **B**: Synthetic trace H7 | unapproved helper returns OS/build and machine attributes | matching request exists\n- **C**: Control H1 | approved asset agent returns the same field types on schedule\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Static analysis | supported operation: host summary | no execution trace\', \'B: Synthetic trace H7 | unapproved helper returns OS/build and machine attributes | matching request exists\', \'C: Control H1 | approved asset agent returns the same field types on schedule\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Classify each record as capability, lab execution evidence or routine inventory. Which fields distinguish H7 from H1?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Write a finding that says exactly what the report supports and what remains unknown for any specific victim.',
        command: ''
      }
    ],
    verification: 'The static description establishes capability. Only H7 demonstrates the operation in the exercise; the report alone does not establish a victim-specific invocation. H1 shows why the returned field names alone are weak evidence.',
    detection: 'Look for a host inventory query or result attributable to a browser-associated helper rather than the approved inventory agent. A process start alone cannot tell you which attributes were read.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1082/'
    ]
  },
  {
    title: 'Distinguish process enumeration from process execution',
    attack_id: 'T1057',
    tactic: 'discovery',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'The backdoor can return a list of running processes; ThreatLabz lists this as a supported operation.',
    objective: 'Decide which evidence shows that a process list was collected, not just that processes ran.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution browser extension / Table 3. ATT&CK mapping: Process Discovery.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Record P2 | process-start stream contains many ordinary application starts\n- **B**: Record P4 | instrumented request to unapproved helper | result schema contains process IDs and image names\n- **C**: Record P6 | approved security sensor takes scheduled process inventory\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Record P2 | process-start stream contains many ordinary application starts\', \'B: Record P4 | instrumented request to unapproved helper | result schema contains process IDs and image names\', \'C: Record P6 | approved security sensor takes scheduled process inventory\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which record demonstrates enumeration by the helper in the exercise? Why is P2 not enough?',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Identify a telemetry source that could distinguish an inventory query from a series of process starts if you did not have the result schema.',
        command: ''
      }
    ],
    verification: 'P4 directly supports enumeration in the synthetic evidence. P2 lists starts observed by a sensor; it does not show that an adversary listed processes. P6 is an expected inventory operation.',
    detection: 'Use purpose-specific endpoint instrumentation or captured result metadata where available. Attribute enumeration to its caller and compare it with approved monitoring tools.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1057/'
    ]
  },
  {
    title: 'Separate WebSocket beaconing from normal browser traffic',
    attack_id: 'T1071.001',
    tactic: 'command-and-control',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 15,
    summary: 'ThreatLabz observed Edgecution using WebSockets with CloudFront-hosted destinations for command and control.',
    objective: 'Select a connection for escalation using browser provenance as well as network behavior.',
    prerequisites: '- Use the evidence printed in this entry; no VM, tenant, sample or network access required.\n- Source: Zscaler ThreatLabz, Edgecution browser extension / Table 2. ATT&CK mapping: Web Protocols.',
    steps: [
      {
        title: 'Read the case evidence',
        body: 'These are fictional, normalized records, not campaign IOCs or raw vendor logs.\n- **A**: Flow W1 | approved collaboration app | interactive managed profile | recurring WebSocket traffic\n- **B**: Flow W2 | alternate Edge profile | unapproved extension E9 | repeated small WebSocket exchanges\n- **C**: Proxy inventory | both destinations use shared cloud infrastructure\nThe optional PowerShell command only displays these same records.',
        command: '@(\'A: Flow W1 | approved collaboration app | interactive managed profile | recurring WebSocket traffic\', \'B: Flow W2 | alternate Edge profile | unapproved extension E9 | repeated small WebSocket exchanges\', \'C: Proxy inventory | both destinations use shared cloud infrastructure\') | Out-String -Width 180'
      },
      {
        title: 'Make the triage decision',
        body: 'Which flow warrants escalation? Identify the endpoint fact that would be lost in a network-only investigation.',
        command: ''
      },
      {
        title: 'State what would confirm it',
        body: 'Describe how to join the flow to a process and profile. State whether the provider or timing alone justifies blocking a whole domain.',
        command: ''
      }
    ],
    verification: 'W2 links the traffic to an unapproved extension in an unusual profile. W1 shows that periodic WebSockets are normal too. The cloud provider is not the unit of attribution.',
    detection: 'Correlate proxy or TLS metadata with browser process identity, profile and extension inventory. If payloads are unavailable, record that limitation rather than labelling every message a command.',
    cleanup: 'No cleanup required. This exercise reads fictional records and makes no changes.',
    references: [
      'https://www.zscaler.com/blogs/security-research/payouts-king-ransomware-initial-access-broker-deploys-new-edgecution',
      'https://attack.mitre.org/techniques/T1071/001/'
    ]
  }
];
