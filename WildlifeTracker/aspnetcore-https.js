// Ensures the ASP.NET Core dev HTTPS certificate is exported as PEM, then
// starts `ng serve` with it. Cert paths are resolved here (not in package.json)
// so `npm start` works the same on Windows, macOS and Linux.
//
//   node aspnetcore-https.js [--name=<cert-name>] [--no-api-wait] [-- <extra ng serve args>]
const fs = require('fs');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const path = require('path');

const baseFolder =
  process.env.APPDATA !== undefined && process.env.APPDATA !== ''
    ? `${process.env.APPDATA}/ASP.NET/https`
    : `${process.env.HOME}/.aspnet/https`;

const args = process.argv.slice(2);
const sep = args.indexOf('--');
const ownArgs = sep === -1 ? args : args.slice(0, sep);
const ngArgs = sep === -1 ? [] : args.slice(sep + 1);

const certificateArg = ownArgs.map(arg => arg.match(/--name=(?<value>.+)/i)).filter(Boolean)[0];
const certificateName = certificateArg ? certificateArg.groups.value : process.env.npm_package_name;

if (!certificateName) {
  console.error('Invalid certificate name. Run this script in the context of an npm/yarn script or pass --name=<<app>> explicitly.');
  process.exit(1);
}

const certFilePath = path.join(baseFolder, `${certificateName}.pem`);
const keyFilePath = path.join(baseFolder, `${certificateName}.key`);

const certsExist = () => fs.existsSync(certFilePath) && fs.existsSync(keyFilePath);

if (!certsExist()) {
  fs.mkdirSync(baseFolder, { recursive: true });
  // Retry once: when the API starts at the same moment (scripts/dev.js, start-dev.sh), both
  // touch the dev cert store and the first export can transiently fail.
  for (let attempt = 1; attempt <= 2 && !certsExist(); attempt++) {
    spawnSync('dotnet', [
      'dev-certs', 'https',
      '--export-path', certFilePath,
      '--format', 'Pem',
      '--no-password',
    ], { stdio: 'inherit', shell: process.platform === 'win32' });
  }
  // Judge success by the files, not the exit code: dev-certs can write the
  // PEM files and still exit non-zero (e.g. when the cert isn't trusted).
  if (!certsExist()) {
    console.error(`Failed to export the ASP.NET Core development certificate to ${baseFolder}.`);
    console.error('Check that the .NET SDK is installed, then run: dotnet dev-certs https');
    process.exit(1);
  }
}

// The dev server proxies /api to the backend (src/proxy.conf.js). If it starts
// before the API is listening (the first `dotnet build` takes a while), every
// proxied request fails with ECONNREFUSED. Wait for the API's port first.
// Pass --no-api-wait (or set API_WAIT_SECONDS=0) to skip, e.g. when running
// the frontend on its own.
const apiWaitSeconds = ownArgs.includes('--no-api-wait')
  ? 0
  : Number(process.env.API_WAIT_SECONDS ?? 180);

function proxyTarget() {
  try {
    const entry = [].concat(require('./src/proxy.conf.js'))[0];
    return entry && entry.target ? new URL(entry.target) : null;
  } catch {
    return null;
  }
}

function canConnect(host, port) {
  return new Promise(resolve => {
    // autoSelectFamily tries both ::1 and 127.0.0.1 for "localhost", like the proxy does.
    const socket = net.connect({ host, port, autoSelectFamily: true });
    const done = ok => { socket.destroy(); resolve(ok); };
    socket.setTimeout(1000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function waitForApi() {
  const target = proxyTarget();
  if (!target || !(apiWaitSeconds > 0)) return;
  const port = Number(target.port) || (target.protocol === 'https:' ? 443 : 80);
  const host = target.hostname.replace(/^\[|\]$/g, '');
  const deadline = Date.now() + apiWaitSeconds * 1000;

  if (await canConnect(host, port)) return;
  console.log(`⏳ Waiting for the API at ${target.origin} before starting the dev server...`);
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 1000));
    if (await canConnect(host, port)) {
      console.log(`✅ API is up at ${target.origin}`);
      return;
    }
  }
  console.warn(`⚠️  API at ${target.origin} isn't reachable after ${apiWaitSeconds}s; starting anyway. ` +
    'API calls will fail with proxy errors until it is running.');
}

let ng;
let stopping = false;

// Forward termination so stopping `npm start` also stops the dev server.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    stopping = true;
    if (ng) ng.kill(signal);
    else process.exit(0);
  });
}

waitForApi().then(() => {
  if (stopping) return;
  ng = spawn('ng', ['serve', '--ssl', '--ssl-cert', certFilePath, '--ssl-key', keyFilePath, ...ngArgs], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  ng.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
});
