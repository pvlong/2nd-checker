import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { WEB_ROOT } from './helpers/bundle.mjs';

const DOWNLOAD_FILES = [
  '2nd-checker-macos.sh',
  '2nd-checker-windows.ps1',
  '2nd-checker-linux.sh',
  '2nd-checker-ios.sh',
  '2nd-checker-android.sh',
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function rawHttpRequest(port, method, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: rawPath,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForServerReady(port, child) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Vite server exited prematurely with code ${child.exitCode}`);
    }
    try {
      const res = await rawHttpRequest(port, 'GET', '/');
      if (res.statusCode && res.statusCode < 500) return;
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for Vite server on port ${port}`);
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  child.kill('SIGTERM');
  const exited = await Promise.race([
    new Promise((resolve) => child.once('exit', () => resolve(true))),
    new Promise((resolve) => setTimeout(() => resolve(false), 3000)),
  ]);
  if (!exited && child.exitCode === null) {
    child.kill('SIGKILL');
    await new Promise((resolve) => child.once('exit', resolve));
  }
}

async function verifyDownloadServer(port, diskDir, modeLabel) {
  for (const fileName of DOWNLOAD_FILES) {
    const expectedBuffer = fs.readFileSync(path.join(diskDir, fileName));
    assert.ok(expectedBuffer.length > 0, `${fileName} on disk must be non-empty`);

    // GET request
    const getRes = await rawHttpRequest(port, 'GET', `/downloads/${fileName}`);
    assert.equal(getRes.statusCode, 200, `[${modeLabel}] GET /downloads/${fileName} status`);
    assert.equal(
      getRes.headers['content-type'],
      'text/plain; charset=utf-8',
      `[${modeLabel}] GET Content-Type for ${fileName}`
    );
    assert.equal(
      getRes.headers['content-disposition'],
      `attachment; filename="${fileName}"`,
      `[${modeLabel}] GET Content-Disposition for ${fileName}`
    );
    assert.equal(
      getRes.headers['x-content-type-options'],
      'nosniff',
      `[${modeLabel}] GET X-Content-Type-Options for ${fileName}`
    );
    assert.equal(
      Number(getRes.headers['content-length']),
      expectedBuffer.length,
      `[${modeLabel}] GET Content-Length for ${fileName}`
    );
    assert.deepEqual(
      getRes.body,
      expectedBuffer,
      `[${modeLabel}] GET body must match disk file for ${fileName}`
    );

    // HEAD request
    const headRes = await rawHttpRequest(port, 'HEAD', `/downloads/${fileName}`);
    assert.equal(headRes.statusCode, 200, `[${modeLabel}] HEAD /downloads/${fileName} status`);
    assert.equal(headRes.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(
      headRes.headers['content-disposition'],
      `attachment; filename="${fileName}"`
    );
    assert.equal(headRes.headers['x-content-type-options'], 'nosniff');
    assert.equal(Number(headRes.headers['content-length']), expectedBuffer.length);
    assert.equal(headRes.body.length, 0, `[${modeLabel}] HEAD body must be empty`);
  }

  // Negative & traversal paths must return 404 (never 200 SPA HTML)
  const badPaths = [
    '/downloads/nonexistent.sh',
    '/downloads/',
    '/downloads/..%2Fpackage.json',
    '/downloads/foo%2Fbar',
    '/downloads/foo%5Cbar',
    '/downloads/%E0%A4%A',
  ];

  for (const badPath of badPaths) {
    const res = await rawHttpRequest(port, 'GET', badPath);
    assert.equal(
      res.statusCode,
      404,
      `[${modeLabel}] GET ${badPath} must return 404, got ${res.statusCode}`
    );
    const bodyText = res.body.toString('utf8');
    assert.doesNotMatch(
      bodyText,
      /<html/i,
      `[${modeLabel}] GET ${badPath} must never fall through to SPA HTML`
    );
  }
}

describe('Local HTTP download delivery (vite dev and vite preview)', () => {
  test('vite dev serves all 5 scripts with proper headers and rejects missing/traversal/malformed paths with 404', async () => {
    const port = await getFreePort();
    const viteBin = path.join(WEB_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    const child = spawn(
      process.execPath,
      [viteBin, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: WEB_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    try {
      await waitForServerReady(port, child);
      await verifyDownloadServer(port, path.join(WEB_ROOT, 'public', 'downloads'), 'vite dev');
    } finally {
      await stopServer(child);
    }
  });

  test('vite preview serves all 5 scripts with proper headers and rejects missing/traversal/malformed paths with 404', async () => {
    const distDownloads = path.join(WEB_ROOT, 'dist', 'downloads');
    if (!fs.existsSync(path.join(distDownloads, '2nd-checker-macos.sh'))) {
      const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
      execFileSync(npmCmd, ['run', 'build'], { cwd: WEB_ROOT, stdio: 'pipe' });
    }

    const port = await getFreePort();
    const viteBin = path.join(WEB_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
    const child = spawn(
      process.execPath,
      [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      {
        cwd: WEB_ROOT,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    try {
      await waitForServerReady(port, child);
      await verifyDownloadServer(port, distDownloads, 'vite preview');
    } finally {
      await stopServer(child);
    }
  });
});
