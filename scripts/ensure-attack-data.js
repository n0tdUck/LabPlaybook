// Makes sure src/data/attack-enterprise.json exists. If it is missing (for example it was never committed),
// downloads MITRE's ATT&CK Enterprise bundle and builds it. Runs during the Docker and Render builds.
//   ATTACK_VERSION=17.1   pin a release instead of the latest
//   ATTACK_DATA_URL=...   download from somewhere else (mirror)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const dest = path.join(__dirname, '..', 'src', 'data', 'attack-enterprise.json');
if (fs.existsSync(dest) && fs.statSync(dest).size > 0) { console.log('ATT&CK data present: ' + dest); process.exit(0); }

const version = (process.env.ATTACK_VERSION || '').trim();
const url = process.env.ATTACK_DATA_URL ||
  `https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack${version ? '-' + version : ''}.json`;

(async () => {
  console.log('ATT&CK data is missing, downloading ' + url);
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const tmp = path.join(os.tmpdir(), `enterprise-attack-${process.pid}.json`);
      fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
      try { execFileSync(process.execPath, [path.join(__dirname, 'build-attack-data.js'), tmp], { stdio: 'inherit' }); }
      finally { fs.rmSync(tmp, { force: true }); }
      return;
    } catch (e) { lastError = e; console.warn(`Attempt ${attempt} failed: ${e.message}`); }
  }
  throw lastError;
})().catch(e => {
  console.error('Could not prepare the ATT&CK data: ' + e.message);
  console.error('Download enterprise-attack.json yourself and run: npm run build:attack -- <file>   (see README, "Updating ATT&CK")');
  process.exit(1);
});
