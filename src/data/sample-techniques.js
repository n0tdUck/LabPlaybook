'use strict';
// Example techniques added to an empty library on first start (SEED_SAMPLE_TECHNIQUES=true).
// They are shown with a SAMPLE label; editors can change or delete them.
// Every command is harmless and meant for an isolated lab machine the student is allowed to use.
module.exports = [
  {
    title: 'List local user accounts',
    attack_id: 'T1087.001',
    tactic: 'discovery',
    platforms: ['Windows', 'Linux'],
    difficulty: 'Beginner',
    est_minutes: 10,
    summary: 'Find out which local accounts exist on a host, the way an intruder does right after getting a shell.',
    objective: 'List the local accounts on the lab host and identify which of them have administrative rights.',
    prerequisites: '- A shell on the lab host as a standard user\n- No extra tools: only built-in commands are used',
    steps: [
      { title: 'List accounts on Windows', body: 'Run this in a Command Prompt or PowerShell window.', command: 'net user' },
      { title: 'List local administrators on Windows', body: 'Members of this group can take full control of the host.', command: 'net localgroup administrators' },
      { title: 'List accounts on Linux', body: 'Accounts with a real login shell are the interesting ones.', command: "grep -vE '(nologin|false)$' /etc/passwd | cut -d: -f1,3,7" },
      { title: 'List sudo-capable users on Linux', body: 'The group is `sudo` on Debian/Ubuntu and `wheel` on RHEL-based systems.', command: 'getent group sudo wheel' }
    ],
    verification: 'You have a list of account names and you can name at least one account with administrative rights.',
    detection: 'Look for `net.exe` / `net1.exe` with `user` or `localgroup` arguments in process creation logs (Windows Security 4688 or Sysmon 1). On Linux, look for reads of `/etc/passwd` by interactive shells in auditd. A single command is normal admin work; several discovery commands within a minute from one session is the signal.',
    cleanup: 'Nothing to clean up: these commands only read information.',
    references: ['https://attack.mitre.org/techniques/T1087/001/']
  },
  {
    title: 'Run a command with PowerShell',
    attack_id: 'T1059.001',
    tactic: 'execution',
    platforms: ['Windows'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'Run a harmless encoded PowerShell command and see what it leaves behind in the logs.',
    objective: 'Execute a PowerShell command in plain and in Base64-encoded form, then find both runs in the event log.',
    prerequisites: '- A Windows lab host\n- PowerShell Script Block Logging turned on (Group Policy: *Turn on PowerShell Script Block Logging*)',
    steps: [
      { title: 'Run a plain command', body: 'This only prints who you are and the host name.', command: 'powershell.exe -NoProfile -Command "whoami; hostname"' },
      { title: 'Build the encoded form', body: 'Attackers encode commands to hide them from a quick look. Run this inside PowerShell and copy the output.', command: "[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes('whoami; hostname'))" },
      { title: 'Run the encoded command', body: 'Replace `<BASE64>` with the text from the previous step.', command: 'powershell.exe -NoProfile -EncodedCommand <BASE64>' }
    ],
    verification: 'Both runs print your user name and the host name. The encoded run shows the same output as the plain one.',
    detection: 'Event ID 4104 in *Microsoft-Windows-PowerShell/Operational* records the decoded script text, even for the encoded run. In process creation logs, alert on `powershell.exe` with `-EncodedCommand` (also `-enc`, `-e`) and `-NoProfile`, especially when the parent is an Office application or a browser.',
    cleanup: 'Close the PowerShell window. Nothing was changed on the host.',
    references: ['https://attack.mitre.org/techniques/T1059/001/']
  },
  {
    title: 'Persist with a scheduled task',
    attack_id: 'T1053.005',
    tactic: 'persistence',
    platforms: ['Windows'],
    difficulty: 'Intermediate',
    est_minutes: 20,
    summary: 'Create a scheduled task that runs a harmless command at every logon, then remove it.',
    objective: 'Show how a scheduled task survives a reboot, and learn which log entries reveal its creation.',
    prerequisites: '- A Windows lab host and a standard user account\n- Audit policy *Other Object Access Events* enabled if you want Security event 4698',
    steps: [
      { title: 'Create the task', body: 'The task only writes a line to a text file in your temp folder.', command: 'schtasks /Create /TN "LabPlaybookSample" /SC ONLOGON /TR "cmd.exe /c echo task-ran >> %TEMP%\\lab-sample.txt" /F' },
      { title: 'Check that it exists', body: '', command: 'schtasks /Query /TN "LabPlaybookSample" /V /FO LIST' },
      { title: 'Trigger it once', body: 'Running it by hand saves you a sign-out.', command: 'schtasks /Run /TN "LabPlaybookSample"' },
      { title: 'Confirm it ran', body: '', command: 'type %TEMP%\\lab-sample.txt' }
    ],
    verification: 'The query shows the task with the trigger *At logon time*, and `lab-sample.txt` contains `task-ran`.',
    detection: 'Security event 4698 (*A scheduled task was created*) contains the full task XML, including the command. *Microsoft-Windows-TaskScheduler/Operational* event 106 records the registration. In process logs, look for `schtasks.exe /Create` started by a user shell or script host, and for tasks whose action points to `cmd.exe`, `powershell.exe` or a path under a user profile.',
    cleanup: 'Delete the task and the file:\n\n`schtasks /Delete /TN "LabPlaybookSample" /F`\n\n`del %TEMP%\\lab-sample.txt`',
    references: ['https://attack.mitre.org/techniques/T1053/005/']
  },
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
      { title: 'Run a second command', body: 'Inside the cache window (15 minutes by default) no password is asked. Any process in this session could do the same.', command: 'sudo whoami' },
      { title: 'Drop the cached credential', body: 'After this, the next sudo command asks for the password again.', command: 'sudo -k' }
    ],
    verification: '`sudo id` prints `uid=0(root)`. The second command runs without a prompt, and after `sudo -k` the prompt is back.',
    detection: 'Every sudo run is written to `/var/log/auth.log` (Debian/Ubuntu) or `/var/log/secure` (RHEL) with the user, terminal, working directory and command. Watch for `sudo -l` from service accounts, for sudo runs from unusual parents such as web server processes, and for changes to `/etc/sudoers` or `/etc/sudoers.d/` (auditd watch with `-w /etc/sudoers -p wa`).',
    cleanup: 'Run `sudo -k` to clear the cached credential. Nothing else was changed.',
    references: ['https://attack.mitre.org/techniques/T1548/003/']
  },
  {
    title: 'Map an AWS account with read-only calls',
    attack_id: 'T1580',
    tactic: 'discovery',
    platforms: ['AWS'],
    difficulty: 'Beginner',
    est_minutes: 15,
    summary: 'Use a set of lab credentials to find out who you are and what is running in the account.',
    objective: 'Identify the caller and list compute and storage resources using read-only AWS CLI calls, then find those calls in CloudTrail.',
    prerequisites: '- A lab AWS account (never a production one)\n- AWS CLI configured with a read-only lab profile, for example `--profile lab`\n- CloudTrail enabled in the lab account',
    steps: [
      { title: 'Find out who you are', body: 'This call needs no permission and is usually the first thing run with found credentials.', command: 'aws sts get-caller-identity --profile lab' },
      { title: 'List virtual machines', body: '', command: 'aws ec2 describe-instances --profile lab --query "Reservations[].Instances[].[InstanceId,State.Name,PrivateIpAddress]" --output table' },
      { title: 'List storage buckets', body: '', command: 'aws s3api list-buckets --profile lab --query "Buckets[].Name" --output table' }
    ],
    verification: 'You know the account ID and the identity ARN you are using, and you have a list of instances and buckets (the lists may be empty in a new lab account).',
    detection: 'CloudTrail records `GetCallerIdentity`, `DescribeInstances` and `ListBuckets` with the access key, source IP and user agent. A burst of different `Describe*` / `List*` calls from one identity in a short time, an identity calling services it never used before, or many `AccessDenied` errors are the usual signs of account discovery.',
    cleanup: 'Nothing to clean up: all calls are read-only.',
    references: ['https://attack.mitre.org/techniques/T1580/']
  }
];
