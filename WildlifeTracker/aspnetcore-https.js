// Ensures the ASP.NET Core dev HTTPS certificate is exported as PEM, then
// starts `ng serve` with it. Cert paths are resolved here (not in package.json)
// so `npm start` works the same on Windows, macOS and Linux.
//
//   node aspnetcore-https.js [--name=<cert-name>] [-- <extra ng serve args>]
const fs = require('fs');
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
  // Retry once: when the API starts at the same moment (start-dev.sh), both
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

const ng = spawn('ng', ['serve', '--ssl', '--ssl-cert', certFilePath, '--ssl-key', keyFilePath, ...ngArgs], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

// Forward termination so stopping `npm start` also stops the dev server.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => ng.kill(signal));
}
ng.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
