// Prepares the Capacitor web folder and copies it, with the config, into the Android project.
// The app loads Ghast from the service (capacitor.config.json, server.url): that is where the sign-in cookie lives.
// www/ holds only the page shown when the service can't be reached on the very first open.
//   GHAST_SERVICE=http://localhost:8787 node scripts/sync.mjs   points a debug build at a local service instead.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'capacitor.config.json'), 'utf8'));
const service = (process.env.GHAST_SERVICE || '').replace(/\/+$/, '');
if (service && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(service)) throw new Error('GHAST_SERVICE must be https, or http on localhost (with adb reverse).');
const appURL = service ? `${service}/app/` : config.server.url;

const www = path.join(root, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
const offline = fs.readFileSync(path.join(root, 'shell', 'offline.html'), 'utf8').replace('__APP_URL__', appURL);
fs.writeFileSync(path.join(www, 'offline.html'), offline);
// Capacitor wants an index.html; with server.url set it is never shown.
fs.writeFileSync(path.join(www, 'index.html'), offline);

execFileSync(process.execPath, [path.join(root, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), 'sync', 'android'], { cwd: root, stdio: 'inherit' });

if (service) {
  // Only in the copy inside the Android project, never in capacitor.config.json.
  const copied = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'capacitor.config.json');
  const c = JSON.parse(fs.readFileSync(copied, 'utf8'));
  c.server.url = appURL;
  fs.writeFileSync(copied, JSON.stringify(c, null, 2));
  console.log(`The app will open ${appURL}`);
}
