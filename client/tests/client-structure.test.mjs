import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(clientRoot, '..');

test('Tauri v2 configuration and manifest are valid JSON with required fields', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(clientRoot, 'client.manifest.json'), 'utf8'));
  assert.equal(manifest.framework, 'tauri-v2');
  assert.equal(manifest.schemaVersion, '1.0');
  assert.equal(manifest.payloadSource, 'local-agent');

  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(clientRoot, 'src-tauri', 'tauri.conf.json'), 'utf8'),
  );
  assert.equal(tauriConf.productName, '2ndcheck.app');
  assert.equal(tauriConf.identifier, 'app.2ndcheck.desktop');
  assert.equal(tauriConf.build.frontendDist, '../../web/dist');
  assert.equal(tauriConf.build.devUrl, 'http://localhost:5173');

  const cap = JSON.parse(
    fs.readFileSync(path.join(clientRoot, 'src-tauri', 'capabilities', 'default.json'), 'utf8'),
  );
  assert.ok(Array.isArray(cap.permissions) && cap.permissions.includes('core:default'));
});

test('Required Rust backend modules and icons exist', () => {
  const requiredFiles = [
    'package.json',
    'src-tauri/Cargo.toml',
    'src-tauri/build.rs',
    'src-tauri/src/main.rs',
    'src-tauri/src/lib.rs',
    'src-tauri/src/schema.rs',
    'src-tauri/src/collectors/mod.rs',
    'src-tauri/src/collectors/hosts.rs',
    'src-tauri/src/collectors/local_os.rs',
    'src-tauri/src/collectors/mobile_usb.rs',
    'src-tauri/icons/32x32.png',
    'src-tauri/icons/128x128.png',
    'src-tauri/icons/icon.png',
  ];

  for (const rel of requiredFiles) {
    const full = path.join(clientRoot, rel);
    assert.ok(fs.existsSync(full), `Missing required desktop file: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Desktop file is empty: ${rel}`);
  }
});

test('Rust lib.rs registers all 4 Tauri IPC commands used by web desktopBridge.ts', () => {
  const libRs = fs.readFileSync(path.join(clientRoot, 'src-tauri', 'src', 'lib.rs'), 'utf8');
  const bridgeTs = fs.readFileSync(
    path.resolve(clientRoot, '..', 'web', 'src', 'lib', 'desktopBridge.ts'),
    'utf8',
  );

  for (const cmd of [
    'get_runtime_info',
    'scan_local_machine',
    'list_usb_devices',
    'scan_usb_device',
  ]) {
    assert.ok(libRs.includes(cmd), `lib.rs missing Tauri command: ${cmd}`);
    assert.ok(bridgeTs.includes(`'${cmd}'`), `desktopBridge.ts missing invoke for: ${cmd}`);
  }
});

test('Release packaging script and cross-OS bundle icons (.ico, .icns) are configured', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(clientRoot, 'package.json'), 'utf8'));
  assert.match(
    pkg.scripts?.build ?? '',
    /scripts\/build-release\.mjs/,
    'client/package.json build script must invoke scripts/build-release.mjs',
  );

  const buildScriptPath = path.join(clientRoot, 'scripts', 'build-release.mjs');
  assert.ok(fs.existsSync(buildScriptPath), 'Missing client/scripts/build-release.mjs');
  assert.ok(fs.statSync(buildScriptPath).size > 0, 'client/scripts/build-release.mjs is empty');

  const tauriConf = JSON.parse(
    fs.readFileSync(path.join(clientRoot, 'src-tauri', 'tauri.conf.json'), 'utf8'),
  );
  const icons = tauriConf.bundle?.icon;
  assert.ok(Array.isArray(icons) && icons.length > 0, 'tauri.conf.json bundle.icon must be non-empty');
  assert.ok(
    icons.some((i) => i.endsWith('.ico')),
    'tauri.conf.json bundle.icon must include a .ico icon for Windows builds',
  );
  assert.ok(
    icons.some((i) => i.endsWith('.icns')),
    'tauri.conf.json bundle.icon must include a .icns icon for macOS builds',
  );

  for (const relIcon of icons) {
    const iconPath = path.join(clientRoot, 'src-tauri', relIcon);
    assert.ok(fs.existsSync(iconPath), `Referenced bundle icon does not exist: ${relIcon}`);
    assert.ok(fs.statSync(iconPath).size > 0, `Referenced bundle icon is empty: ${relIcon}`);
  }
});

test('GitHub Actions workflow build-desktop.yml is valid YAML and configures per-OS zip + release upload on v* tags', () => {
  const workflowPath = path.join(repoRoot, '.github', 'workflows', 'build-desktop.yml');
  assert.ok(fs.existsSync(workflowPath), 'Missing .github/workflows/build-desktop.yml');

  const parsedJson = execFileSync(
    'python3',
    [
      '-c',
      'import yaml, json, sys; print(json.dumps(yaml.safe_load(open(sys.argv[1], encoding="utf-8"))))',
      workflowPath,
    ],
    { encoding: 'utf8' },
  );
  const wf = JSON.parse(parsedJson);

  // Note: PyYAML parses unquoted `on:` as boolean true in YAML 1.1
  const triggers = wf.on ?? wf[true];
  assert.ok(triggers && typeof triggers === 'object', 'Workflow triggers (on:) must exist');
  assert.ok(
    Array.isArray(triggers.push?.tags) && triggers.push.tags.includes('v*'),
    "Workflow must trigger on push.tags including 'v*'",
  );

  const jobs = wf.jobs ?? {};
  const hasContentsWrite =
    wf.permissions?.contents === 'write' ||
    Object.values(jobs).some((j) => j?.permissions?.contents === 'write');
  assert.ok(hasContentsWrite, 'Workflow must declare permissions: contents: write for GitHub Releases');

  const buildJob = jobs['build-tauri'];
  assert.ok(buildJob, 'Workflow must define build-tauri job');
  const matrixEntries = buildJob.strategy?.matrix?.include ?? [];
  const osNames = matrixEntries.map((m) => m.name);
  for (const requiredOs of ['linux', 'macos', 'windows']) {
    assert.ok(osNames.includes(requiredOs), `Matrix missing OS: ${requiredOs}`);
  }

  const buildSteps = buildJob.steps ?? [];
  const packStep = buildSteps.find(
    (s) =>
      typeof s.run === 'string' &&
      (s.run.includes('npm run build') || s.run.includes('build-release.mjs')),
  );
  assert.ok(packStep, 'build-tauri must run client build/zip packaging step');

  const uploadStep = buildSteps.find(
    (s) => typeof s.uses === 'string' && s.uses.startsWith('actions/upload-artifact@'),
  );
  assert.ok(uploadStep, 'build-tauri must upload per-OS artifacts via actions/upload-artifact');
  assert.ok(
    typeof uploadStep.with?.name === 'string' && uploadStep.with.name.includes('${{ matrix.name }}'),
    `Upload artifact name must be unique per matrix OS, got: ${uploadStep?.with?.name}`,
  );
  assert.ok(
    typeof uploadStep.with?.path === 'string' && uploadStep.with.path.includes('client/dist'),
    `Upload artifact path must include client/dist, got: ${uploadStep?.with?.path}`,
  );

  const releaseJob = Object.values(jobs).find(
    (j) =>
      Array.isArray(j.steps) &&
      j.steps.some(
        (s) =>
          typeof s.uses === 'string' &&
          (s.uses.includes('action-gh-release') || s.uses.includes('gh-release')),
      ),
  );
  assert.ok(releaseJob, 'Workflow must include a GitHub Release upload job');
  assert.match(
    String(releaseJob.if ?? ''),
    /refs\/tags\/v/,
    'Release job must be gated on refs/tags/v* tags',
  );
  const rawYaml = fs.readFileSync(workflowPath, 'utf8');
  assert.match(rawYaml, /release-assets|dist\/\*\.zip|\*\.zip/, 'Workflow must package/upload .zip release assets');
});

test('Rust collectors and build-release.mjs uphold read-only auditability and English-uniform backend', () => {
  const rustSrcDir = path.join(clientRoot, 'src-tauri', 'src');
  const rsFiles = [];
  const collectRs = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) collectRs(full);
      else if (entry.name.endsWith('.rs')) rsFiles.push(full);
    }
  };
  collectRs(rustSrcDir);
  assert.ok(rsFiles.length > 0, 'Expected Rust source files under src-tauri/src');

  const destructiveRustPatterns = [
    /\bfs::write\b/,
    /\bOpenOptions\b/,
    /\bfs::remove_file\b/,
    /\bfs::remove_dir\b/,
    /\bfs::remove_dir_all\b/,
    /\brm\s+-rf\b/,
    /\bmkfs\b/,
    /\bdiskpart\b/i,
    /\breg\s+(add|delete)\b/i,
  ];

  for (const file of rsFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pattern of destructiveRustPatterns) {
      assert.doesNotMatch(
        content,
        pattern,
        `Forbidden write/destructive pattern ${pattern} found in ${path.relative(clientRoot, file)}`,
      );
    }
  }

  const mobileUsbRs = fs.readFileSync(
    path.join(clientRoot, 'src-tauri', 'src', 'collectors', 'mobile_usb.rs'),
    'utf8',
  );
  // Check for any Vietnamese / Latin-Extended diacritics (while permitting ASCII and middle-dot separator U+00B7)
  assert.doesNotMatch(
    mobileUsbRs,
    /[\u00C0-\u024F\u1E00-\u1EFF]/,
    'mobile_usb.rs must not contain Vietnamese or non-English diacritic strings',
  );

  const buildReleasePath = path.join(clientRoot, 'scripts', 'build-release.mjs');
  const buildReleaseCode = fs.readFileSync(buildReleasePath, 'utf8');
  for (const forbidden of [/\bcurl\b/, /\bwget\b/, /\bInvoke-WebRequest\b/i, /\bmkfs\b/, /\bdiskpart\b/i]) {
    assert.doesNotMatch(
      buildReleaseCode,
      forbidden,
      `Forbidden network/destructive pattern ${forbidden} found in scripts/build-release.mjs`,
    );
  }
});

test('scripts/build-release.mjs --package-only packages mock OS bundles into clean .zip + .sha256 archives', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), '2ndcheck-client-pkg-'));
  const tmpBundle = path.join(tmpRoot, 'bundle');
  const tmpDist = path.join(tmpRoot, 'dist');

  try {
    let expectedFiles = [];
    if (process.platform === 'linux') {
      fs.mkdirSync(path.join(tmpBundle, 'deb'), { recursive: true });
      fs.mkdirSync(path.join(tmpBundle, 'appimage'), { recursive: true });
      fs.writeFileSync(path.join(tmpBundle, 'deb', '2ndcheck.app_0.1.0_amd64.deb'), 'mock-deb-binary');
      fs.writeFileSync(path.join(tmpBundle, 'appimage', '2ndcheck.app_0.1.0_amd64.AppImage'), 'mock-appimage-binary');
      expectedFiles = ['2ndcheck.app_0.1.0_amd64.deb', '2ndcheck.app_0.1.0_amd64.AppImage'];
    } else if (process.platform === 'darwin') {
      fs.mkdirSync(path.join(tmpBundle, 'dmg'), { recursive: true });
      fs.writeFileSync(path.join(tmpBundle, 'dmg', '2ndcheck.app_0.1.0_aarch64.dmg'), 'mock-dmg-binary');
      expectedFiles = ['2ndcheck.app_0.1.0_aarch64.dmg'];
    } else if (process.platform === 'win32') {
      fs.mkdirSync(path.join(tmpBundle, 'nsis'), { recursive: true });
      fs.mkdirSync(path.join(tmpBundle, 'msi'), { recursive: true });
      fs.writeFileSync(path.join(tmpBundle, 'nsis', '2ndcheck.app_0.1.0_x64-setup.exe'), 'mock-nsis-exe');
      fs.writeFileSync(path.join(tmpBundle, 'msi', '2ndcheck.app_0.1.0_x64_en-US.msi'), 'mock-msi');
      expectedFiles = ['2ndcheck.app_0.1.0_x64-setup.exe', '2ndcheck.app_0.1.0_x64_en-US.msi'];
    } else {
      return;
    }

    execFileSync(
      process.execPath,
      [
        path.join(clientRoot, 'scripts', 'build-release.mjs'),
        '--package-only',
        '--bundle-dir',
        tmpBundle,
        '--dist-dir',
        tmpDist,
      ],
      { cwd: clientRoot, encoding: 'utf8' },
    );

    const distEntries = fs.readdirSync(tmpDist);
    const zipFiles = distEntries.filter((f) => f.endsWith('.zip'));
    const shaFiles = distEntries.filter((f) => f.endsWith('.zip.sha256'));

    assert.equal(zipFiles.length, 1, `Expected 1 .zip archive in dist, got: ${distEntries.join(', ')}`);
    assert.equal(shaFiles.length, 1, `Expected 1 .zip.sha256 file in dist, got: ${distEntries.join(', ')}`);
    assert.equal(shaFiles[0], `${zipFiles[0]}.sha256`);

    const zipPath = path.join(tmpDist, zipFiles[0]);
    const shaPath = path.join(tmpDist, shaFiles[0]);
    assert.ok(fs.statSync(zipPath).size > 0, 'Generated .zip archive must be non-empty');

    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
    const recordedSha = fs.readFileSync(shaPath, 'utf8').trim().split(/\s+/)[0];
    assert.equal(recordedSha, actualSha, '.sha256 file must match SHA-256 of generated .zip');

    if (process.platform === 'linux' || process.platform === 'darwin') {
      const entriesRaw = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
      const entries = entriesRaw
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && s !== './');
      for (const expected of expectedFiles) {
        const matched = entries.some((e) => e === expected || e === `./${expected}`);
        assert.ok(
          matched,
          `Expected top-level archive entry ${expected} in ${zipFiles[0]}, got: ${entries.join(', ')}`,
        );
        assert.equal(
          entries.some((e) => e.includes('src-tauri') || e.includes('bundle/')),
          false,
          `Archive must not contain nested src-tauri/bundle paths, got: ${entries.join(', ')}`,
        );
      }
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
