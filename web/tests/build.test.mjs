import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { WEB_ROOT } from './helpers/bundle.mjs';

const EXPECTED_SCRIPTS = [
  '2nd-checker-macos.sh',
  '2nd-checker-windows.ps1',
  '2nd-checker-linux.sh',
  '2nd-checker-ios.sh',
  '2nd-checker-android.sh',
];

test('TypeScript check and Vite production build (npm run build) succeed with 0 errors', () => {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const output = execFileSync(npmCmd, ['run', 'build'], {
    cwd: WEB_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  assert.match(output, /built in/i);

  const distIndex = path.join(WEB_ROOT, 'dist', 'index.html');
  assert.equal(fs.existsSync(distIndex), true, 'dist/index.html must exist after build');

  const html = fs.readFileSync(distIndex, 'utf8');
  assert.match(html, /2ndcheck\.app/);
  assert.match(html, /Công cụ hỗ trợ kiểm tra thiết bị cũ/);

  for (const fileName of EXPECTED_SCRIPTS) {
    const srcFile = path.join(WEB_ROOT, 'public', 'downloads', fileName);
    const distFile = path.join(WEB_ROOT, 'dist', 'downloads', fileName);
    assert.equal(fs.existsSync(distFile), true, `dist/downloads/${fileName} must exist`);
    assert.deepEqual(
      fs.readFileSync(distFile),
      fs.readFileSync(srcFile),
      `dist/downloads/${fileName} must match public/downloads/${fileName}`
    );
  }
});
