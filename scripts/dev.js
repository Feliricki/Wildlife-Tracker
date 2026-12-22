#!/usr/bin/env node
// =============================================================================
// Wildlife Tracker development startup (Windows, macOS, Linux, WSL2)
// =============================================================================
// Starts WildlifeTrackerAPI (https://localhost:40443) and WildlifeTracker
// (https://localhost:4200). The frontend proxies /api to the API and waits for
// it to be listening before serving (see WildlifeTracker/aspnetcore-https.js).
//
//   node scripts/dev.js [--real] [--tab | --window] [--backend-only |
//                        --frontend-only] [--no-watch] [--help]
//
// Only Node built-ins are used, so this runs without `npm install` at the root.
'use strict';

const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');
const API_DIR = path.join(ROOT, 'WildlifeTrackerAPI');
const WEB_DIR = path.join(ROOT, 'WildlifeTracker');
const IS_WINDOWS = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const WSL_DISTRO = IS_WINDOWS ? '' : process.env.WSL_DISTRO_NAME || '';

// ----------------------------------------------------------------------------
// Output
// ----------------------------------------------------------------------------
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = code => text => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const red = paint('31');
const green = paint('32');
const yellow = paint('33');
const cyan = paint('36');
const magenta = paint('35');

const info = msg => console.log(cyan(msg));
const ok = msg => console.log(green(msg));
const warn = msg => console.log(yellow(msg));
function fail(msg) {
  console.error(red(`❌ Error: ${msg}`));
  process.exit(1);
}

// ----------------------------------------------------------------------------
// Options
// ----------------------------------------------------------------------------
const HELP = `Usage: node scripts/dev.js [OPTIONS]   (or: npm run dev -- [OPTIONS])

Options:
  --real           Use real MoveBank data (needs MoveBank, AWS and database secrets).
                   The default is generated data. --dummy is accepted and does nothing.
  --tab            Run each service in its own new tab
                   (Windows Terminal incl. from WSL2, iTerm2, Ghostty)
  --window         Run each service in its own new window
                   (also Terminal.app and the classic Windows console)
  --backend-only   Start only the API
  --frontend-only  Start only the frontend
  --no-watch       Run the API without dotnet watch (no hot reload)
  --help           Show this help message`;

const opts = { dummy: true, mode: 'inline', backendOnly: false, frontendOnly: false, noWatch: false };
for (const arg of process.argv.slice(2)) {
  switch (arg) {
    case '--dummy': opts.dummy = true; break;
    case '--real': opts.dummy = false; break;
    case '--backend-only': opts.backendOnly = true; break;
    case '--frontend-only': opts.frontendOnly = true; break;
    case '--no-watch': opts.noWatch = true; break;
    case '--tab':
    case '--window':
      if (opts.mode !== 'inline') fail('use only one of --tab and --window.');
      opts.mode = arg.slice(2);
      break;
    case '--help':
    case '-h':
      console.log(HELP);
      process.exit(0);
      break;
    default:
      fail(`unknown option ${arg}. Use --help for usage information.`);
  }
}
if (opts.backendOnly && opts.frontendOnly) fail('use only one of --backend-only and --frontend-only.');


// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

// Windows needs a shell to run npm.cmd and friends. Node warns about passing an
// args array with shell: true, so join it ourselves (none of our args has spaces).
function spawnCommand(cmd, options) {
  return IS_WINDOWS
    ? spawn(cmd.join(' '), { ...options, shell: true })
    : spawn(cmd[0], cmd.slice(1), options);
}

function commandWorks(cmd) {
  const result = IS_WINDOWS
    ? spawnSync(`${cmd} --version`, { shell: true, stdio: 'ignore' })
    : spawnSync(cmd, ['--version'], { stdio: 'ignore' });
  return result.status === 0;
}

function hasCommand(cmd) {
  const finder = IS_WINDOWS ? 'where' : 'which';
  return spawnSync(finder, [cmd], { stdio: 'ignore' }).status === 0;
}

// Single-quote a string for bash/zsh: it's typed into a new tab's shell
const shellQuote = s => `'${s.replace(/'/g, `'\\''`)}'`;

// ----------------------------------------------------------------------------
// Separate tabs/windows (--tab / --window)
// ----------------------------------------------------------------------------
// Terminal.app only gets windows: its tabs can only be scripted by faking
// keypresses (needs Accessibility permission, breaks easily).

function detectTerminal() {
  if (IS_WINDOWS) return hasCommand('wt.exe') ? 'windows-terminal' : 'windows-console';
  if (WSL_DISTRO) return hasCommand('wt.exe') ? 'wsl-windows-terminal' : null;
  if (IS_MAC) {
    switch (process.env.TERM_PROGRAM) {
      case 'iTerm.app': return 'iterm2';
      case 'ghostty': return 'ghostty';
      // Terminal.app, or an unscriptable host (VS Code, tmux...):
      // Terminal.app windows work from anywhere on macOS
      default: return 'terminal-app';
    }
  }
  return null;
}

const APPLESCRIPT = {
  iterm2: `
on run argv
    set {theMode, theTitle, theCmd} to argv
    tell application id "com.googlecode.iterm2"
        if theMode is "tab" and (count of windows) > 0 then
            tell current window to set newTab to (create tab with default profile)
            set theSession to current session of newTab
        else
            set newWindow to (create window with default profile)
            set theSession to current session of newWindow
        end if
        tell theSession
            set name to theTitle
            write text theCmd
        end tell
    end tell
end run`,
  ghostty: `
on run argv
    set {theMode, theTitle, theDir, theCmd} to argv
    tell application id "com.mitchellh.ghostty"
        set cfg to new surface configuration
        set initial working directory of cfg to theDir
        set initial input of cfg to theCmd & linefeed
        if theMode is "tab" and (count of windows) > 0 then
            set newTab to new tab in front window with configuration cfg
        else
            set newWindow to new window with configuration cfg
            set newTab to selected tab of newWindow
        end if
        try
            set name override of newTab to theTitle
        end try
    end tell
end run`,
  'terminal-app': `
on run argv
    set {theTitle, theCmd} to argv
    tell application id "com.apple.Terminal"
        activate
        set newTab to do script theCmd
        try
            set custom title of newTab to theTitle
        end try
    end tell
end run`,
};

// Returns true if the tab/window was opened
function openInTerminal(terminal, mode, title, dir, cmd) {
  const cmdLine = cmd.join(' ');
  const cdAndRun = `cd ${shellQuote(dir)} && ${cmdLine}`;
  // -w 0 = the most recent Windows Terminal window, -w new = a new one
  const wtWindow = mode === 'window' ? 'new' : '0';
  let result;

  switch (terminal) {
    case 'iterm2':
      result = spawnSync('osascript', ['-', mode, title, cdAndRun], { input: APPLESCRIPT.iterm2 });
      break;
    case 'ghostty':
      result = spawnSync('osascript', ['-', mode, title, dir, cmdLine], { input: APPLESCRIPT.ghostty });
      break;
    case 'terminal-app':
      result = spawnSync('osascript', ['-', title, cdAndRun], { input: APPLESCRIPT['terminal-app'] });
      break;
    case 'windows-terminal':
      // cmd /k keeps the tab open after the service stops, like the other terminals
      result = spawnSync('wt.exe', ['-w', wtWindow, 'new-tab', '--title', title, '-d', dir, 'cmd', '/k', ...cmd], { stdio: 'ignore' });
      break;
    case 'windows-console':
      // `start` treats the first quoted argument as the title, so build the line ourselves
      result = spawnSync('cmd.exe', ['/d', '/s', '/c', `start "${title}" /D "${dir}" cmd /k ${cmdLine}`],
        { windowsVerbatimArguments: true, stdio: 'ignore' });
      break;
    case 'wsl-windows-terminal': {
      // No ';' in the command: wt treats it as a separator. The shell is
      // interactive (-i) so nvm/.bashrc PATH setup applies, and stays open
      // after the service exits.
      const userShell = process.env.SHELL || 'bash';
      result = spawnSync('wt.exe', ['-w', wtWindow, 'new-tab', '--title', title,
        'wsl.exe', '-d', WSL_DISTRO, '--cd', dir, '--',
        userShell, '-lic', `${cmdLine} || true && exec ${userShell} -l`], { stdio: 'ignore' });
      break;
    }
    default:
      return false;
  }
  return result.status === 0;
}

// ----------------------------------------------------------------------------
// Running both services in this terminal (default)
// ----------------------------------------------------------------------------
const children = [];
let stopping = false;

function runInline(name, color, dir, cmd) {
  const label = color(`[${name}]`.padEnd(6));
  const child = spawnCommand(cmd, {
    cwd: dir,
    // Nothing reads the keyboard: two services sharing it would compete for keys.
    // Not detached: the services stay in this terminal's session, so Ctrl+C
    // reaches every process directly.
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      // Output is piped (to prefix it), so tools turn colours off unless told
      FORCE_COLOR: process.env.FORCE_COLOR ?? '1',
      DOTNET_SYSTEM_CONSOLE_ALLOW_ANSI_COLOR_REDIRECTION: 'true',
    },
  });
  for (const stream of [child.stdout, child.stderr]) {
    readline.createInterface({ input: stream }).on('line', line => {
      console.log(`${label} ${line}`);
      // Without the keyboard, dotnet watch ignores Ctrl+C: the API itself stops
      // cleanly, then the watcher idles. That line means the API is down, so
      // end the watcher instead of waiting for the force-kill timeout.
      if (stopping && /Waiting for a file to change/.test(line)) killTree(child.pid);
    });
  }
  child.on('error', err => console.log(`${label} ${red(`failed to start: ${err.message}`)}`));
  child.on('exit', (code, signal) => {
    if (!stopping) console.log(`${label} ${yellow(`exited (${signal || `code ${code}`})`)}`);
    if (children.every(c => c.exitCode !== null || c.signalCode !== null) && !stopping) process.exit(0);
  });
  children.push(child);
}

const isRunning = child => child.exitCode === null && child.signalCode === null;

// A process and all its descendants (macOS/Linux)
function processTree(pid) {
  const pids = [pid];
  for (let i = 0; i < pids.length; i++) {
    const found = spawnSync('pgrep', ['-P', String(pids[i])], { encoding: 'utf8' }).stdout || '';
    pids.push(...found.split('\n').filter(Boolean).map(Number));
  }
  return pids;
}

function signalTree(pid, signal) {
  for (const p of processTree(pid)) {
    try {
      process.kill(p, signal);
    } catch {
      // already gone
    }
  }
}

// Kill a service and everything it started
function killTree(pid) {
  if (IS_WINDOWS) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  else signalTree(pid, 'SIGKILL');
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  warn('\n🛑 Shutting down services...');
  // Ctrl+C (SIGINT) already reached every process from the terminal. For
  // anything else (SIGTERM, SIGHUP), pass a Ctrl+C to every process ourselves:
  // dotnet watch doesn't forward it to the API. (No POSIX signals on Windows.)
  if (signal !== 'SIGINT' && !IS_WINDOWS) {
    children.filter(isRunning).forEach(c => signalTree(c.pid, 'SIGINT'));
  }
  // Give them time to stop cleanly, then force-kill what's left
  const deadline = Date.now() + 10_000;
  const timer = setInterval(() => {
    const running = children.filter(isRunning);
    if (running.length && Date.now() < deadline) return;
    running.forEach(c => killTree(c.pid));
    clearInterval(timer);
    ok('✅ Services stopped.');
    process.exit(0);
  }, 250);
}

// ----------------------------------------------------------------------------
// Main
// ----------------------------------------------------------------------------
info('🎯 Wildlife Tracker Development Startup');
info('======================================');

const startApi = !opts.frontendOnly;
const startWeb = !opts.backendOnly;

if (startApi) {
  if (!fs.existsSync(path.join(API_DIR, 'WildlifeTrackerAPI.csproj'))) fail('WildlifeTrackerAPI/WildlifeTrackerAPI.csproj not found.');
  if (!commandWorks('dotnet')) fail('dotnet not found. Please install the .NET 10 SDK.');
}
if (startWeb) {
  if (!fs.existsSync(path.join(WEB_DIR, 'package.json'))) fail('WildlifeTracker/package.json not found.');
  if (!commandWorks('npm')) fail('npm not found. Please install Node.js.');
}

let terminal = null;
if (opts.mode !== 'inline') {
  terminal = detectTerminal();
  if (!terminal) {
    warn(`⚠️  --${opts.mode} isn't supported in this terminal; running everything here instead.`);
    opts.mode = 'inline';
  } else if (opts.mode === 'tab' && terminal === 'terminal-app') {
    warn("⚠️  Terminal.app tabs can't be opened reliably from a script; using new windows instead.");
    opts.mode = 'window';
  } else if (opts.mode === 'tab' && terminal === 'windows-console') {
    warn('⚠️  Windows Terminal (wt.exe) not found; using new console windows instead.');
    opts.mode = 'window';
  }
}

// Install before any service starts, so a first run in a new tab can't race it
if (startWeb && !fs.existsSync(path.join(WEB_DIR, 'node_modules'))) {
  warn('📦 Installing npm dependencies...');
  const install = IS_WINDOWS
    ? spawnSync('npm install', { cwd: WEB_DIR, stdio: 'inherit', shell: true })
    : spawnSync('npm', ['install'], { cwd: WEB_DIR, stdio: 'inherit' });
  if (install.status !== 0) fail('npm install failed.');
}

const services = [];
if (startApi) {
  const profile = opts.dummy ? 'DummyData' : 'WildlifeTrackerAPI';
  if (opts.dummy) warn('🧪 Using generated dummy data');
  const cmd = opts.noWatch
    ? ['dotnet', 'run', '--launch-profile', profile]
    : ['dotnet', 'watch', 'run', '--launch-profile', profile];
  services.push({ name: 'api', title: 'API', color: magenta, dir: API_DIR, cmd });
}
if (startWeb) {
  // --frontend-only: no API was started here, so don't wait for one
  const cmd = opts.frontendOnly ? ['npm', 'start', '--', '--no-api-wait'] : ['npm', 'start'];
  services.push({ name: 'web', title: 'Frontend', color: cyan, dir: WEB_DIR, cmd });
}

for (const s of services) {
  info(`▶️  ${s.title}: ${s.cmd.join(' ')}`);
  if (opts.mode === 'inline') {
    runInline(s.name, s.color, s.dir, s.cmd);
  } else if (!openInTerminal(terminal, opts.mode, s.title, s.dir, s.cmd)) {
    if (IS_MAC) warn('   macOS may have blocked it: allow your terminal under System Settings › Privacy & Security › Automation.');
    fail(`couldn't open a new ${opts.mode} for ${s.title}. Run without --${opts.mode} to start everything here.`);
  }
}

console.log('');
if (startApi) info('📡 API: https://localhost:40443 (Swagger: https://localhost:40443/swagger)');
if (startWeb) info('🌐 Frontend: https://localhost:4200 (starts once the API is up; may take a moment to compile)');
console.log('');

if (opts.mode === 'inline') {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, shutdown);
  warn('⏹️  Press Ctrl+C to stop all services.');
} else {
  ok(`✨ Services are running in their own ${opts.mode}s.`);
  warn(`⏹️  Press Ctrl+C in a ${opts.mode} to stop that service.`);
}
