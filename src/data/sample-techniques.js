'use strict';
// Sample entries so a fresh install has something to look at. They are flagged is_sample
// and labelled SAMPLE in the UI; editors can edit or delete them.
module.exports = [
  {
    title: 'Run commands with PowerShell',
    attack_id: 'T1059.001',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'Use PowerShell to run commands on a lab host and see what a defender can record about it.',
    objective: 'Understand how PowerShell is used to execute commands, and where that activity is logged.',
    prerequisites: '- A Windows 10/11 or Server lab VM\n- A local user account\n- PowerShell Script Block Logging enabled (see step 1)',
    steps: [
      { title: 'Turn on Script Block Logging', body: 'Open an **elevated** PowerShell window and enable logging so your activity is recorded.', command: 'New-Item -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\PowerShell\\ScriptBlockLogging" -Force\nSet-ItemProperty -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\PowerShell\\ScriptBlockLogging" -Name EnableScriptBlockLogging -Value 1' },
      { title: 'Run a few discovery commands', body: 'Open a normal PowerShell window and run:', command: 'whoami /all\nGet-Process | Select-Object -First 5\nGet-ChildItem Env:' },
      { title: 'Run an encoded command', body: 'Attackers often hide commands with `-EncodedCommand`. Encode a harmless command and run it.', command: '$cmd = \'Write-Output "Hello from the lab"\'\n$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))\npowershell.exe -NoProfile -EncodedCommand $enc' }
    ],
    verification: 'The console prints `Hello from the lab`. Event ID **4104** entries appear in *Applications and Services Logs > Microsoft > Windows > PowerShell > Operational* and show the decoded script text.',
    detection: '- Event ID 4104 (Script Block Logging) shows the decoded command\n- Look for `-EncodedCommand`, `-enc`, `-nop`, `-w hidden` in process command lines (Sysmon Event ID 1, Security 4688)',
    cleanup: 'Leave logging on for the rest of the lab. To remove it later:\n```\nRemove-Item -Path "HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\PowerShell\\ScriptBlockLogging" -Recurse\n```',
    references: ['https://attack.mitre.org/techniques/T1059/001/', 'https://learn.microsoft.com/powershell/module/microsoft.powershell.core/about/about_logging_windows']
  },
  {
    title: 'Persist with a cron job',
    attack_id: 'T1053.003',
    tactic: 'persistence',
    platforms: ['Linux', 'macOS'],
    difficulty: 'Beginner',
    est_minutes: 10,
    summary: 'Create a user cron job that runs every minute, then find it the way a defender would.',
    objective: 'See how scheduled jobs keep code running after logout or reboot.',
    prerequisites: '- A Linux or macOS lab VM\n- A normal user account with a shell',
    steps: [
      { title: 'Add a cron entry', body: 'Append a job that writes a timestamp to a file every minute.', command: '(crontab -l 2>/dev/null; echo "* * * * * date >> /tmp/lab-cron.txt") | crontab -' },
      { title: 'Wait and check', body: 'Wait at least one minute, then read the file.', command: 'sleep 70; cat /tmp/lab-cron.txt' },
      { title: 'Hunt for it', body: 'Switch to the defender role and list every user crontab.', command: 'crontab -l\nsudo ls -la /var/spool/cron/crontabs/ 2>/dev/null || sudo ls -la /var/spool/cron/' }
    ],
    verification: '`/tmp/lab-cron.txt` gains one new line each minute, and `crontab -l` shows the entry.',
    detection: '- File changes under `/var/spool/cron/` and `/etc/cron*`\n- `crontab` process executions in auditd or EDR telemetry',
    cleanup: '```\ncrontab -l | grep -v lab-cron | crontab -\nrm -f /tmp/lab-cron.txt\n```',
    references: ['https://attack.mitre.org/techniques/T1053/003/']
  },
  {
    title: 'Enumerate local accounts',
    attack_id: 'T1087.001',
    tactic: 'discovery',
    platforms: ['Windows', 'Linux', 'macOS'],
    difficulty: 'Beginner',
    est_minutes: 10,
    summary: 'List local users and groups with built-in tools on each operating system.',
    objective: 'Learn which built-in commands reveal local accounts, and why attackers run them early.',
    prerequisites: '- One Windows and one Linux or macOS lab VM',
    steps: [
      { title: 'Windows', body: 'In Command Prompt or PowerShell:', command: 'net user\nnet localgroup administrators\nGet-LocalUser' },
      { title: 'Linux', body: 'In a terminal:', command: 'cat /etc/passwd | cut -d: -f1\ngetent group sudo' },
      { title: 'macOS', body: 'In Terminal:', command: 'dscl . list /Users | grep -v "^_"\ndscl . read /Groups/admin GroupMembership' }
    ],
    verification: 'Each command prints the account names on that host, including your own user.',
    detection: '- Bursts of `net.exe`, `net1.exe`, `dscl` or reads of `/etc/passwd` from one session\n- Windows Security Event ID 4798 (local group membership enumerated)',
    cleanup: 'Nothing to clean up: these commands only read information.',
    references: ['https://attack.mitre.org/techniques/T1087/001/']
  },
  {
    title: 'Enumerate Entra ID users',
    attack_id: 'T1087.004',
    tactic: 'discovery',
    platforms: ['Entra ID'],
    difficulty: 'Intermediate',
    est_minutes: 20,
    summary: 'Use Microsoft Graph PowerShell with an ordinary user account to list directory users.',
    objective: 'Show that any signed-in Entra ID user can read much of the directory by default.',
    prerequisites: '- A lab Entra ID tenant (never production)\n- A standard, non-admin test user\n- The Microsoft.Graph PowerShell module: `Install-Module Microsoft.Graph -Scope CurrentUser`',
    steps: [
      { title: 'Sign in as the test user', body: 'Request read-only scopes.', command: 'Connect-MgGraph -Scopes "User.ReadBasic.All","Group.Read.All"' },
      { title: 'List users and groups', body: '', command: 'Get-MgUser -All | Select-Object DisplayName,UserPrincipalName\nGet-MgGroup -All | Select-Object DisplayName' }
    ],
    verification: 'You see the users and groups in the tenant even though the test account has no admin role.',
    detection: '- Entra ID sign-in logs for *Microsoft Graph Command Line Tools*\n- Microsoft Graph activity logs showing many `/users` reads from one account',
    cleanup: '```\nDisconnect-MgGraph\n```',
    references: ['https://attack.mitre.org/techniques/T1087/004/']
  },
  {
    title: 'Discover AWS infrastructure',
    attack_id: 'T1580',
    tactic: 'discovery',
    platforms: ['AWS'],
    difficulty: 'Intermediate',
    est_minutes: 20,
    summary: 'Use the AWS CLI with lab credentials to map instances, buckets and identity.',
    objective: 'Understand what a stolen access key reveals, and how CloudTrail records it.',
    prerequisites: '- A lab AWS account with CloudTrail enabled\n- AWS CLI v2 and a test IAM user with read-only access',
    steps: [
      { title: 'Check who you are', body: '', command: 'aws sts get-caller-identity' },
      { title: 'List resources', body: 'Run these in the lab region.', command: 'aws ec2 describe-instances --query "Reservations[].Instances[].InstanceId"\naws s3 ls\naws iam list-users' },
      { title: 'Find your activity in CloudTrail', body: 'Switch to the defender role.', command: 'aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=GetCallerIdentity --max-results 5' }
    ],
    verification: 'The CLI returns your identity ARN and resource lists, and CloudTrail shows the matching events.',
    detection: '- CloudTrail: `GetCallerIdentity` followed by many `Describe*`/`List*` calls from one key\n- GuardDuty findings such as *Discovery:IAMUser/AnomalousBehavior*',
    cleanup: 'Deactivate the test access key when the lab ends:\n```\naws iam update-access-key --user-name <test-user> --access-key-id <key-id> --status Inactive\n```',
    references: ['https://attack.mitre.org/techniques/T1580/']
  }
];
