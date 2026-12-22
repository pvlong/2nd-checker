import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');
const tauriConfPath = path.join(clientRoot, 'src-tauri', 'tauri.conf.json');

function parseArgs(argv) {
  let packageOnly = false;
  let bundleDir = process.env.BUILD_BUNDLE_DIR || path.join(clientRoot, 'src-tauri', 'target', 'release', 'bundle');
  let distDir = process.env.BUILD_DIST_DIR || path.join(clientRoot, 'dist');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--package-only') {
      packageOnly = true;
    } else if (arg === '--bundle-dir' && argv[i + 1]) {
      bundleDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--bundle-dir=')) {
      bundleDir = path.resolve(arg.slice('--bundle-dir='.length));
    } else if (arg === '--dist-dir' && argv[i + 1]) {
      distDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith('--dist-dir=')) {
      distDir = path.resolve(arg.slice('--dist-dir='.length));
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  return { packageOnly, bundleDir, distDir };
}

function getPlatformConfig(platform = process.platform) {
  if (platform === 'linux') {
    return {
      osSlug: 'linux',
      bundlesArg: 'deb,appimage',
      sources: [
        { subdir: 'deb', ext: '.deb', isDir: false },
        { subdir: 'appimage', ext: '.AppImage', isDir: false },
      ],
    };
  }
  if (platform === 'darwin') {
    return {
      osSlug: 'macos',
      bundlesArg: 'dmg,app',
      sources: [
        { subdir: 'dmg', ext: '.dmg', isDir: false },
        { subdir: 'macos', ext: '.app', isDir: true },
      ],
    };
  }
  if (platform === 'win32') {
    return {
      osSlug: 'windows',
      bundlesArg: 'msi,nsis',
      sources: [
        { subdir: 'nsis', ext: '.exe', isDir: false },
        { subdir: 'msi', ext: '.msi', isDir: false },
      ],
    };
  }
  throw new Error(`Unsupported build platform: ${platform}`);
}

function getArchSlug(arch = process.arch) {
  if (arch === 'x64') return 'x86_64';
  if (arch === 'arm64') return 'arm64';
  return arch;
}

function runTauriBuild(bundlesArg) {
  const require = createRequire(import.meta.url);
  const cliPkgPath = require.resolve('@tauri-apps/cli/package.json');
  const tauriBinPath = path.join(path.dirname(cliPkgPath), 'tauri.js');

  const env = { ...process.env };
  if (process.platform === 'linux') {
    if (!env.NO_STRIP) {
      env.NO_STRIP = 'true';
    }
    if (!env.APPIMAGE_EXTRACT_AND_RUN) {
      env.APPIMAGE_EXTRACT_AND_RUN = '1';
    }
  }

  console.log(`[build-release] Running tauri build (--bundles ${bundlesArg})...`);
  execFileSync(process.execPath, [tauriBinPath, 'build', '--bundles', bundlesArg], {
    cwd: clientRoot,
    env,
    stdio: 'inherit',
  });
}

function collectArtifacts(bundleDir, sources) {
  const artifacts = [];

  for (const { subdir, ext, isDir } of sources) {
    const dirPath = path.join(bundleDir, subdir);
    if (!fs.existsSync(dirPath)) {
      continue;
    }

    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.name.toLowerCase().endsWith(ext.toLowerCase())) {
        continue;
      }
      if (isDir ? entry.isDirectory() : entry.isFile()) {
        artifacts.push({
          name: entry.name,
          fullPath: path.join(dirPath, entry.name),
          isDir,
        });
      }
    }
  }

  return artifacts;
}

function cleanStaleDistOutputs(distDir) {
  fs.mkdirSync(distDir, { recursive: true });
  for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
    if (entry.isFile() && (entry.name.endsWith('.zip') || entry.name.endsWith('.sha256'))) {
      fs.rmSync(path.join(distDir, entry.name), { force: true });
    }
  }
}

function stageArtifacts(artifacts, stagingDir) {
  for (const artifact of artifacts) {
    const destPath = path.join(stagingDir, artifact.name);
    if (artifact.isDir) {
      if (process.platform === 'darwin') {
        execFileSync('ditto', [artifact.fullPath, destPath], { stdio: 'inherit' });
      } else {
        fs.cpSync(artifact.fullPath, destPath, { recursive: true });
      }
    } else {
      fs.copyFileSync(artifact.fullPath, destPath);
    }
  }
}

function createZipArchive(stagingDir, outputZipPath) {
  if (process.platform === 'linux') {
    execFileSync('zip', ['-r', outputZipPath, '.'], {
      cwd: stagingDir,
      stdio: 'inherit',
    });
    return;
  }
  if (process.platform === 'darwin') {
    execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', stagingDir, outputZipPath], {
      stdio: 'inherit',
    });
    return;
  }
  if (process.platform === 'win32') {
    const psSingleQuote = (value) => value.replace(/'/g, "''");
    const sourcePattern = psSingleQuote(path.join(stagingDir, '*'));
    const destination = psSingleQuote(outputZipPath);
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Compress-Archive -Path '${sourcePattern}' -DestinationPath '${destination}' -Force`,
      ],
      { stdio: 'inherit' },
    );
    return;
  }
  throw new Error(`Unsupported zip packaging platform: ${process.platform}`);
}

function writeSha256(zipPath) {
  const hash = createHash('sha256');
  hash.update(fs.readFileSync(zipPath));
  const digest = hash.digest('hex');
  const shaPath = `${zipPath}.sha256`;
  fs.writeFileSync(shaPath, `${digest}  ${path.basename(zipPath)}\n`, 'utf8');
  return shaPath;
}

function main() {
  const { packageOnly, bundleDir, distDir } = parseArgs(process.argv.slice(2));
  const platformCfg = getPlatformConfig();

  if (!packageOnly) {
    runTauriBuild(platformCfg.bundlesArg);
  }

  const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
  const productName = tauriConf.productName || '2ndcheck.app';
  const version = tauriConf.version || '0.1.0';
  const archSlug = getArchSlug();

  const artifacts = collectArtifacts(bundleDir, platformCfg.sources);
  if (artifacts.length === 0) {
    console.error(
      `[build-release] Error: No release bundle artifacts found for ${platformCfg.osSlug} in ${bundleDir}`,
    );
    process.exit(1);
  }

  cleanStaleDistOutputs(distDir);

  const archiveName = `${productName}-${version}-${platformCfg.osSlug}-${archSlug}.zip`;
  const outputZipPath = path.join(distDir, archiveName);
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), '2ndcheck-release-'));

  try {
    stageArtifacts(artifacts, stagingDir);
    createZipArchive(stagingDir, outputZipPath);
    const shaPath = writeSha256(outputZipPath);
    console.log(
      `[build-release] Packaged ${artifacts.length} artifact(s) into ${outputZipPath} (sha256: ${shaPath})`,
    );
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

main();
