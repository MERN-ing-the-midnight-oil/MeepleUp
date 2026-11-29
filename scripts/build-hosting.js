#!/usr/bin/env node
/**
 * Build a Firebase Hosting root that serves:
 *   /           → marketing site (docs/)
 *   /app/**     → Expo web SPA export
 *   /matcher/** → Meeple Matcher (Vite) SPA
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.join(__dirname, '..');
const hostingDir = path.join(root, 'hosting');
const appDir = path.join(hostingDir, 'app');
const matcherDir = path.join(hostingDir, 'matcher');
const docsDir = path.join(root, 'docs');
const matcherDist = path.join(root, 'matcher', 'dist');

const rmrf = (dir) => {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

const copyRecursive = (src, dest, { skipNames = [], skipExtensions = [] } = {}) => {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (skipNames.includes(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry), { skipNames, skipExtensions });
    }
    return;
  }
  if (skipExtensions.some((ext) => src.endsWith(ext))) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
};

console.log('Cleaning hosting/ …');
rmrf(hostingDir);
fs.mkdirSync(appDir, { recursive: true });

console.log('Exporting Expo web → hosting/app …');
execSync('npx expo export --platform web --output-dir hosting/app', {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

console.log('Building Meeple Matcher → matcher/dist …');
execSync('npm --prefix matcher run build', {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

console.log('Copying docs/ → hosting/ (marketing) …');
copyRecursive(docsDir, hostingDir, {
  // Never clobber SPAs; ignore ops markdown, stale docs/app, and GitHub Pages CNAME
  skipNames: ['app', 'matcher', 'CNAME'],
  skipExtensions: ['.md'],
});

console.log('Copying matcher/dist → hosting/matcher …');
if (!fs.existsSync(path.join(matcherDist, 'index.html'))) {
  console.error('Matcher build did not produce matcher/dist/index.html');
  process.exit(1);
}
copyRecursive(matcherDist, matcherDir);

const emailVerifiedSource = path.join(root, 'web', 'email-verified.html');
const emailVerifiedDest = path.join(appDir, 'email-verified.html');
if (fs.existsSync(emailVerifiedSource)) {
  fs.copyFileSync(emailVerifiedSource, emailVerifiedDest);
  console.log('Copied email-verified.html → hosting/app/');
} else {
  console.warn('email-verified.html not found, skipping');
}

// Tiny placeholder so /app without trailing slash still resolves as a directory
const appIndex = path.join(appDir, 'index.html');
if (!fs.existsSync(appIndex)) {
  console.error('Expo export did not produce hosting/app/index.html');
  process.exit(1);
}

console.log('Hosting build ready at hosting/');
