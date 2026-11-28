import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();

test('vercel.json is valid and configured for Vite SPA output & rewrites', () => {
  const raw = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
  const cfg = JSON.parse(raw);
  assert.equal(cfg.framework, 'vite');
  assert.equal(cfg.outputDirectory, 'dist');
  assert.equal(cfg.buildCommand, 'npm run build');
  assert.ok(Array.isArray(cfg.rewrites) && cfg.rewrites.length >= 1, 'SPA rewrites must exist');
  assert.equal(cfg.rewrites[0].destination, '/index.html');
});

test('index.html retains original RMS branding and Google Fonts for Preview/Production parity', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /REZA MANAGEMENT SYSTEM \(RMS\)/);
  assert.match(html, /Plus\+Jakarta\+Sans/);
  assert.match(html, /Hind\+Siliguri/);
  assert.match(html, /Noto\+Naskh\+Arabic/);
});

test('src/lib/api.ts supports VITE_API_BASE_URL and avoids localStorage session tokens', () => {
  const apiSrc = fs.readFileSync(path.join(root, 'src/lib/api.ts'), 'utf8');
  assert.match(apiSrc, /VITE_API_BASE_URL/);
  assert.doesNotMatch(apiSrc, /localStorage\.setItem|sessionStorage\.setItem/);
});

test('AuthScreen bundles hero artwork via ES import for Vercel build parity', () => {
  const authSrc = fs.readFileSync(path.join(root, 'src/components/AuthScreen.tsx'), 'utf8');
  assert.match(authSrc, /import heroAtriumImg from '\.\.\/assets\/images\/rms_enterprise_hero_1795839662266\.jpg'/);
  assert.ok(
    fs.existsSync(path.join(root, 'src/assets/images/rms_enterprise_hero_1795839662266.jpg')),
    'Hero image asset must exist in src/assets/images/'
  );
});

test('Multilingual i18n supports English, Bangla, and Urdu RTL', () => {
  const i18nSrc = fs.readFileSync(path.join(root, 'src/lib/i18n.ts'), 'utf8');
  assert.match(i18nSrc, /code:\s*'en'/);
  assert.match(i18nSrc, /code:\s*'bn'/);
  assert.match(i18nSrc, /code:\s*'ur'.*dir:\s*'rtl'/);
});

test('Security hygiene: .env.example contains placeholders only and .gitignore excludes .env secrets', () => {
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  assert.match(envExample, /VITE_API_BASE_URL/);
  assert.doesNotMatch(envExample, /AIza[0-9A-Za-z\-_]{30,}/);
  const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8');
  assert.match(gitignore, /\.env/);
  assert.match(gitignore, /node_modules\//);
  assert.match(gitignore, /dist\//);
});
