import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { bundleWebEntry, REPO_ROOT, WEB_ROOT } from './helpers/bundle.mjs';

const DOWNLOADS_DIR = path.join(WEB_ROOT, 'public', 'downloads');
const SCRIPTS_DIR = path.join(REPO_ROOT, 'scripts');

const SCRIPT_FILES = [
  '2nd-checker-macos.sh',
  '2nd-checker-windows.ps1',
  '2nd-checker-linux.sh',
  '2nd-checker-ios.sh',
  '2nd-checker-android.sh',
];

let analyzerBundle;
let checklistBundle;
let i18nBundle;
let tempDirs = [];

function makeTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeExecutable(dir, name, content) {
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, content, { mode: 0o755 });
  return filePath;
}

function validateJsonThroughApp(rawStdout, osPlatform, expectedPlatform, expectedSource) {
  const { parseInspectionJson, analyzePayload, computeVerdict } = analyzerBundle.mod;
  const { getTranslations } = i18nBundle.mod;
  const { getChecklistForDevice } = checklistBundle.mod;

  const t = getTranslations('vi');
  const parsed = parseInspectionJson(rawStdout, osPlatform, t);
  assert.equal(parsed.error, undefined, `parseInspectionJson returned error: ${parsed.error}`);
  assert.ok(parsed.payload, 'parseInspectionJson must return payload');
  assert.equal(parsed.payload.schemaVersion, '1.0');
  assert.equal(parsed.payload.platform, expectedPlatform);
  assert.equal(parsed.payload.source, expectedSource);
  assert.match(parsed.payload.collectedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  assert.ok(parsed.payload.device?.modelName, 'device.modelName must be non-empty');

  const findings = analyzePayload(parsed.payload, t);
  assert.ok(Array.isArray(findings) && findings.length > 0, 'analyzePayload must produce findings');

  const category = expectedPlatform === 'ios' || expectedPlatform === 'android' ? 'phone' : 'laptop';
  const checklist = getChecklistForDevice(category, osPlatform, t);
  const verdict = computeVerdict(checklist, {}, findings, t);
  assert.ok(['pass', 'fail', 'insufficient'].includes(verdict.level));
  assert.ok(verdict.label.length > 0);

  return { payload: parsed.payload, findings, verdict };
}

before(async () => {
  analyzerBundle = await bundleWebEntry('src/lib/payloadAnalyzer.ts');
  checklistBundle = await bundleWebEntry('src/data/macChecklist.ts');
  i18nBundle = await bundleWebEntry('src/i18n/index.ts');
});

after(() => {
  analyzerBundle?.cleanup();
  checklistBundle?.cleanup();
  i18nBundle?.cleanup();
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Helper scripts sync, branding, syntax, and execution', () => {
  test('web/public/downloads/2nd-checker-* are byte-identical to scripts/2nd-checker-* and scripts/macos-check.sh', () => {
    for (const fileName of SCRIPT_FILES) {
      const pubFile = path.join(DOWNLOADS_DIR, fileName);
      const scriptFile = path.join(SCRIPTS_DIR, fileName);
      assert.equal(fs.existsSync(pubFile), true, `Missing ${pubFile}`);
      assert.equal(fs.existsSync(scriptFile), true, `Missing ${scriptFile}`);

      const res = spawnSync('diff', ['-q', pubFile, scriptFile], { encoding: 'utf8' });
      assert.equal(res.status, 0, `diff -q failed for ${fileName}: ${res.stdout} ${res.stderr}`);
    }

    const macPub = path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh');
    const macLegacy = path.join(SCRIPTS_DIR, 'macos-check.sh');
    assert.equal(fs.existsSync(macLegacy), true, 'Missing scripts/macos-check.sh');
    const res = spawnSync('diff', ['-q', macPub, macLegacy], { encoding: 'utf8' });
    assert.equal(res.status, 0, `diff -q failed for macos-check.sh: ${res.stdout} ${res.stderr}`);
  });

  test('All 5 scripts contain 2ndcheck.app branding headers and status prefix', () => {
    for (const fileName of SCRIPT_FILES) {
      const content = fs.readFileSync(path.join(DOWNLOADS_DIR, fileName), 'utf8');
      assert.match(content, /# 2ndcheck\.app/, `${fileName} missing # 2ndcheck.app header`);
      assert.match(
        content,
        /# Homepage:\s*https:\/\/2ndcheck\.app/,
        `${fileName} missing Homepage: https://2ndcheck.app`
      );
      assert.match(content, /\[2ndcheck\.app\]/, `${fileName} missing [2ndcheck.app] message tag`);
      const executableLines = content
        .split(/\r?\n/)
        .filter((line) => !line.trimStart().startsWith('#') && !/^\s*echo\b/.test(line))
        .join('\n');

      if (fileName === '2nd-checker-ios.sh' || fileName === '2nd-checker-android.sh') {
        assert.doesNotMatch(executableLines, /\bsudo\b/i, `${fileName} must not execute sudo`);
      } else if (fileName === '2nd-checker-linux.sh' || fileName === '2nd-checker-macos.sh') {
        assert.match(content, /Optional sudo/i, `${fileName} header should note optional sudo`);
        assert.match(executableLines, /\[ -t 0 \]/, `${fileName} must gate sudo prompt on TTY`);
        assert.match(
          executableLines,
          /CHECKER_PROMPT_SUDO/,
          `${fileName} must support CHECKER_PROMPT_SUDO test gate`
        );
        assert.match(executableLines, /sudo -v/, `${fileName} must validate sudo via sudo -v`);
        assert.match(
          executableLines,
          /sudo -n\b[^\n]*2>\/dev\/null \|\| true|sudo -n\b/,
          `${fileName} must invoke elevated commands non-interactively with sudo -n`
        );
      }
    }
  });

  test('Shell scripts pass zsh -n / bash -n syntax validation', () => {
    execFileSync('zsh', ['-n', path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')]);
    execFileSync('zsh', ['-n', path.join(SCRIPTS_DIR, 'macos-check.sh')]);
    execFileSync('bash', ['-n', path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')]);
    execFileSync('bash', ['-n', path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')]);
    execFileSync('bash', ['-n', path.join(DOWNLOADS_DIR, '2nd-checker-android.sh')]);
  });

  test('2nd-checker-windows.ps1 passes structural syntax and JSON-contract validation', () => {
    const ps1Path = path.join(DOWNLOADS_DIR, '2nd-checker-windows.ps1');
    const ps1 = fs.readFileSync(ps1Path, 'utf8');

    assert.match(ps1, /ConvertTo-Json\s+-Depth/);
    assert.match(ps1, /schemaVersion\s*=\s*"1\.0"/);
    assert.match(ps1, /source\s*=\s*"windows-script"/);
    assert.match(ps1, /platform\s*=\s*"windows"/);
    assert.match(ps1, /Set-Clipboard/);
    assert.match(ps1, /CHECKER_HOSTS_FILE/);
    assert.match(ps1, /hostsChecked\s*=/);
    assert.match(ps1, /hostsStatus\s*=/);
    assert.match(ps1, /suspiciousHostsEntries\s*=/);

    // Ensure EstimatedChargeRemaining is never assigned/used in battery capacity calculation
    const nonCommentLines = ps1
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n');
    assert.doesNotMatch(
      nonCommentLines,
      /EstimatedChargeRemaining/,
      '2nd-checker-windows.ps1 must never use EstimatedChargeRemaining'
    );

    // Check balanced {}, (), [] outside PowerShell strings and comments
    let braces = 0;
    let parens = 0;
    let brackets = 0;
    let inDoubleQuote = false;
    let inSingleQuote = false;
    const lines = ps1.split(/\r?\n/);

    for (const line of lines) {
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        const next = line[i + 1];

        if (!inDoubleQuote && !inSingleQuote && ch === '#') {
          break;
        }
        if (inDoubleQuote) {
          if (ch === '`' && next !== undefined) {
            i += 1;
            continue;
          }
          if (ch === '"') inDoubleQuote = false;
          continue;
        }
        if (inSingleQuote) {
          if (ch === "'" && next === "'") {
            i += 1;
            continue;
          }
          if (ch === "'") inSingleQuote = false;
          continue;
        }

        if (ch === '"') inDoubleQuote = true;
        else if (ch === "'") inSingleQuote = true;
        else if (ch === '{') braces += 1;
        else if (ch === '}') braces -= 1;
        else if (ch === '(') parens += 1;
        else if (ch === ')') parens -= 1;
        else if (ch === '[') brackets += 1;
        else if (ch === ']') brackets -= 1;

        assert.ok(braces >= 0, 'Unbalanced closing brace in PowerShell script');
        assert.ok(parens >= 0, 'Unbalanced closing paren in PowerShell script');
        assert.ok(brackets >= 0, 'Unbalanced closing bracket in PowerShell script');
      }
    }

    assert.equal(inDoubleQuote, false, 'Unclosed double quote in PowerShell script');
    assert.equal(inSingleQuote, false, 'Unclosed single quote in PowerShell script');
    assert.equal(braces, 0, 'Unbalanced {} in PowerShell script');
    assert.equal(parens, 0, 'Unbalanced () in PowerShell script');
    assert.equal(brackets, 0, 'Unbalanced [] in PowerShell script');
  });

  test('2nd-checker-linux.sh executes directly with closed stdin and outputs valid InspectionPayload v1.0 JSON', () => {
    const res = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DISPLAY: '', WAYLAND_DISPLAY: '' },
      timeout: 10000,
    });

    assert.equal(res.status, 0, `2nd-checker-linux.sh failed: ${res.stderr}`);
    assert.match(res.stderr, /\[2ndcheck\.app\]/);
    const { payload, findings } = validateJsonThroughApp(
      res.stdout,
      'unix',
      'linux',
      'linux-script'
    );
    assert.equal(typeof payload.security?.depEnrolled, 'boolean');
    assert.equal(typeof payload.security?.mdmEnrolled, 'boolean');
    assert.equal(typeof payload.security?.hostsChecked, 'boolean');
    assert.ok(['clean', 'suspicious', 'unreadable'].includes(payload.security?.hostsStatus));
    assert.equal(
      findings.some((f) => f.category === 'security'),
      true,
      'Linux payload should produce a security finding so mdm-security updates'
    );
    assert.equal(
      findings.some(
        (f) =>
          f.id === 'sec-hosts-ok' ||
          f.id === 'sec-hosts-bypass' ||
          f.id === 'sec-hosts-unreadable'
      ),
      true,
      'Linux payload should emit a hosts inspection finding'
    );
  });

  test('Linux & macOS scripts gate interactive sudo safely (closed stdin, declined n, and mocked elevated reads)', () => {
    const macScripts = [
      { label: '2nd-checker-macos.sh', file: path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh') },
      { label: 'scripts/macos-check.sh', file: path.join(SCRIPTS_DIR, 'macos-check.sh') },
    ];

    // 1. Non-interactive closed-stdin must never block or invoke sudo even when sudo exists on PATH
    const binNoPrompt = makeTempDir('mock-sudo-noprompt-');
    const sudoMarkerNoPrompt = path.join(binNoPrompt, 'sudo-called');
    writeExecutable(
      binNoPrompt,
      'sudo',
      `#!/usr/bin/env bash\ntouch "${sudoMarkerNoPrompt}"\nexit 1\n`
    );
    writeExecutable(binNoPrompt, 'system_profiler', '#!/usr/bin/env bash\necho "      Model Name: MacTest"\n');
    writeExecutable(binNoPrompt, 'sw_vers', '#!/usr/bin/env bash\necho "15.3"\n');
    writeExecutable(binNoPrompt, 'profiles', '#!/usr/bin/env bash\nexit 0\n');
    writeExecutable(binNoPrompt, 'csrutil', '#!/usr/bin/env bash\necho "enabled"\n');
    writeExecutable(binNoPrompt, 'ioreg', '#!/usr/bin/env bash\nexit 0\n');

    const closedLinux = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PATH: `${binNoPrompt}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
      timeout: 5000,
    });
    assert.equal(closedLinux.status, 0, closedLinux.stderr);
    assert.equal(fs.existsSync(sudoMarkerNoPrompt), false, 'Closed stdin must not call sudo on Linux');
    JSON.parse(closedLinux.stdout);

    for (const macScript of macScripts) {
      const closedMac = spawnSync('zsh', [macScript.file], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: `${binNoPrompt}:${process.env.PATH}` },
        timeout: 5000,
      });
      assert.equal(closedMac.status, 0, `${macScript.label}: ${closedMac.stderr}`);
      assert.equal(
        fs.existsSync(sudoMarkerNoPrompt),
        false,
        `Closed stdin must not call sudo on ${macScript.label}`
      );
      JSON.parse(closedMac.stdout);
    }

    // 2. CHECKER_PROMPT_SUDO=1 + "n\n" prompts on stderr, declines cleanly, and never invokes sudo
    const declinedLinux = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      input: 'n\n',
      env: {
        ...process.env,
        CHECKER_PROMPT_SUDO: '1',
        PATH: `${binNoPrompt}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
      timeout: 5000,
    });
    assert.equal(declinedLinux.status, 0, declinedLinux.stderr);
    assert.match(declinedLinux.stderr, /Run optional sudo/);
    assert.match(declinedLinux.stderr, /Continuing in non-sudo mode/);
    assert.equal(fs.existsSync(sudoMarkerNoPrompt), false, 'Declined sudo must not call sudo on Linux');
    JSON.parse(declinedLinux.stdout);

    const declinedMac = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      input: 'n\n',
      env: {
        ...process.env,
        CHECKER_PROMPT_SUDO: '1',
        PATH: `${binNoPrompt}:${process.env.PATH}`,
      },
      timeout: 5000,
    });
    assert.equal(declinedMac.status, 0, declinedMac.stderr);
    assert.match(declinedMac.stderr, /Run optional sudo/);
    assert.match(declinedMac.stderr, /Continuing in non-sudo mode/);
    assert.equal(fs.existsSync(sudoMarkerNoPrompt), false, 'Declined sudo must not call sudo on macOS');
    JSON.parse(declinedMac.stdout);

    // 3. CHECKER_PROMPT_SUDO=1 + "y\n" with mocked sudo/smartctl/dmidecode populates deeper fields (Linux)
    const binElevatedLinux = makeTempDir('mock-linux-elevated-');
    const dmidecodeLog = path.join(binElevatedLinux, 'dmidecode-called');
    writeExecutable(
      binElevatedLinux,
      'sudo',
      `#!/usr/bin/env bash
if [ "$1" = "-v" ]; then exit 0; fi
if [ "$1" = "-n" ]; then shift; fi
exec "$@"
`
    );
    writeExecutable(
      binElevatedLinux,
      'lsblk',
      '#!/usr/bin/env bash\necho "nvme0n1 disk 512110190592 SAMSUNG MZVL2512HCJQ"\n'
    );
    writeExecutable(
      binElevatedLinux,
      'smartctl',
      `#!/usr/bin/env bash
cat <<'OUT'
SMART overall-health self-assessment test result: PASSED
Percentage Used:                    18%
Data Units Written:                 25,000,000 [12.8 TB]
OUT
`
    );
    writeExecutable(
      binElevatedLinux,
      'dmidecode',
      `#!/usr/bin/env bash
echo "$*" >> "${dmidecodeLog}"
case "$2" in
  system-serial-number) echo "DMI-SER-888" ;;
  system-manufacturer) echo "Lenovo" ;;
  system-product-name) echo "ThinkPad X1 Carbon" ;;
esac
`
    );

    const elevLinuxRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      input: 'y\n',
      env: {
        ...process.env,
        CHECKER_PROMPT_SUDO: '1',
        PATH: `${binElevatedLinux}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
      timeout: 5000,
    });
    assert.equal(elevLinuxRes.status, 0, elevLinuxRes.stderr);
    const { payload: pElevLinux } = validateJsonThroughApp(
      elevLinuxRes.stdout,
      'unix',
      'linux',
      'linux-script'
    );
    assert.equal(pElevLinux.storage.smartStatus, 'Passed');
    assert.equal(pElevLinux.storage.percentageUsed, 18);
    assert.equal(pElevLinux.storage.tbwTb, 12.8);

    // 4. Linux elevated nvme smart-log fallback (without smartctl)
    const binNvmeLinux = makeTempDir('mock-linux-nvme-elev-');
    fs.copyFileSync(path.join(binElevatedLinux, 'sudo'), path.join(binNvmeLinux, 'sudo'));
    fs.chmodSync(path.join(binNvmeLinux, 'sudo'), 0o755);
    fs.copyFileSync(path.join(binElevatedLinux, 'lsblk'), path.join(binNvmeLinux, 'lsblk'));
    fs.chmodSync(path.join(binNvmeLinux, 'lsblk'), 0o755);
    writeExecutable(
      binNvmeLinux,
      'smartctl',
      '#!/usr/bin/env bash\nexit 1\n'
    );
    writeExecutable(
      binNvmeLinux,
      'nvme',
      `#!/usr/bin/env bash
cat <<'OUT'
Smart Log for NVME device:nvme0n1 namespace-id:ffffffff
critical_warning                    : 0x01
percentage_used                     : 85%
data_units_written                  : 100,000,000
OUT
`
    );

    const nvmeLinuxRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      input: 'y\n',
      env: {
        ...process.env,
        CHECKER_PROMPT_SUDO: '1',
        PATH: `${binNvmeLinux}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
      timeout: 5000,
    });
    assert.equal(nvmeLinuxRes.status, 0, nvmeLinuxRes.stderr);
    const { payload: pNvmeLinux } = validateJsonThroughApp(
      nvmeLinuxRes.stdout,
      'unix',
      'linux',
      'linux-script'
    );
    assert.equal(pNvmeLinux.storage.smartStatus, 'Failed');
    assert.equal(pNvmeLinux.storage.percentageUsed, 85);
    assert.equal(pNvmeLinux.storage.tbwTb, 51.2);

    // 5. macOS CHECKER_PROMPT_SUDO=1 + "y\n" with mocked sudo + smartctl populates percentageUsed, tbwTb & fallback smartStatus
    const binElevatedMac = makeTempDir('mock-mac-elevated-');
    fs.copyFileSync(path.join(binElevatedLinux, 'sudo'), path.join(binElevatedMac, 'sudo'));
    fs.chmodSync(path.join(binElevatedMac, 'sudo'), 0o755);
    fs.copyFileSync(path.join(binElevatedLinux, 'smartctl'), path.join(binElevatedMac, 'smartctl'));
    fs.chmodSync(path.join(binElevatedMac, 'smartctl'), 0o755);
    writeExecutable(
      binElevatedMac,
      'system_profiler',
      `#!/usr/bin/env bash
if [ "$1" = "SPHardwareDataType" ]; then
  echo "      Model Name: MacBook Pro"
  echo "      Model Identifier: Mac14,9"
  echo "      Serial Number (system): C02ELEV001"
fi
`
    );
    writeExecutable(binElevatedMac, 'sw_vers', '#!/usr/bin/env bash\necho "15.3.1"\n');
    writeExecutable(
      binElevatedMac,
      'profiles',
      '#!/usr/bin/env bash\necho "Enrolled via DEP: No"\necho "MDM enrollment: No"\n'
    );
    writeExecutable(binElevatedMac, 'csrutil', '#!/usr/bin/env bash\necho "enabled"\n');
    writeExecutable(binElevatedMac, 'ioreg', '#!/usr/bin/env bash\nexit 0\n');
    writeExecutable(binElevatedMac, 'diskutil', '#!/usr/bin/env bash\nexit 0\n');

    for (const macScript of macScripts) {
      const elevMacRes = spawnSync('zsh', [macScript.file], {
        encoding: 'utf8',
        input: 'y\n',
        env: {
          ...process.env,
          CHECKER_PROMPT_SUDO: '1',
          PATH: `${binElevatedMac}:${process.env.PATH}`,
        },
        timeout: 5000,
      });
      assert.equal(elevMacRes.status, 0, `${macScript.label}: ${elevMacRes.stderr}`);
      const { payload: pElevMac } = validateJsonThroughApp(
        elevMacRes.stdout,
        'mac',
        'macos',
        'macos-script'
      );
      assert.equal(pElevMac.storage.smartStatus, 'Passed');
      assert.equal(pElevMac.storage.percentageUsed, 18);
      assert.equal(pElevMac.storage.tbwTb, 12.8);
    }
  });

  test('CHECKER_HOSTS_FILE covers clean (with inline comments & 127.0.1.1 hostname), suspicious MDM/sinkhole redirects, and unreadable states', () => {
    const hostsDir = makeTempDir('mock-hosts-');
    const cleanHostsFile = path.join(hostsDir, 'hosts-clean');
    const suspiciousHostsFile = path.join(hostsDir, 'hosts-suspicious');
    const missingHostsFile = path.join(hostsDir, 'hosts-missing');

    fs.writeFileSync(
      cleanHostsFile,
      [
        '# Standard loopback',
        '127.0.0.1 localhost # inline comment',
        '::1 localhost ip6-localhost ip6-loopback',
        '127.0.1.1 test-laptop.localdomain test-laptop # local host alias',
        '# 0.0.0.0 mdmenrollment.apple.com',
        '',
      ].join('\n'),
      'utf8'
    );

    fs.writeFileSync(
      suspiciousHostsFile,
      [
        '127.0.0.1 localhost # loopback',
        '0.0.0.0 mdmenrollment.apple.com # blocked apple mdm',
        '127.0.0.1 enrollment.manage.microsoft.com',
        '0.0.0.0 custom-sinkhole.example.com',
        '',
      ].join('\n'),
      'utf8'
    );

    const mockBin = makeTempDir('mock-hosts-bin-');
    writeExecutable(
      mockBin,
      'hostname',
      '#!/usr/bin/env bash\nif [ "$1" = "-s" ]; then echo "test-laptop"; else echo "test-laptop.localdomain"; fi\n'
    );
    writeExecutable(
      mockBin,
      'system_profiler',
      '#!/usr/bin/env bash\nif [ "$1" = "SPHardwareDataType" ]; then echo "      Model Name: MacBook Pro"; fi\n'
    );
    writeExecutable(mockBin, 'sw_vers', '#!/usr/bin/env bash\necho "15.3.1"\n');
    writeExecutable(
      mockBin,
      'profiles',
      '#!/usr/bin/env bash\necho "Enrolled via DEP: No"\necho "MDM enrollment: No"\n'
    );
    writeExecutable(mockBin, 'csrutil', '#!/usr/bin/env bash\necho "enabled"\n');
    writeExecutable(mockBin, 'ioreg', '#!/usr/bin/env bash\nexit 0\n');

    const targets = [
      {
        runner: 'bash',
        script: path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh'),
        osPlatform: 'unix',
        platform: 'linux',
        source: 'linux-script',
      },
      {
        runner: 'zsh',
        script: path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh'),
        osPlatform: 'mac',
        platform: 'macos',
        source: 'macos-script',
      },
    ];

    for (const target of targets) {
      // Clean hosts
      const cleanRes = spawnSync(target.runner, [target.script], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: `${mockBin}:${process.env.PATH}`,
          CHECKER_HOSTS_FILE: cleanHostsFile,
          DISPLAY: '',
          WAYLAND_DISPLAY: '',
        },
        timeout: 5000,
      });
      assert.equal(cleanRes.status, 0, cleanRes.stderr);
      const { payload: pClean, findings: fClean } = validateJsonThroughApp(
        cleanRes.stdout,
        target.osPlatform,
        target.platform,
        target.source
      );
      assert.equal(pClean.security.hostsChecked, true);
      assert.equal(pClean.security.hostsStatus, 'clean');
      assert.equal(pClean.security.hostsAppleBlocked, false);
      assert.deepEqual(pClean.security.blockedDomains, []);
      assert.deepEqual(pClean.security.suspiciousHostsEntries, []);
      assert.equal(
        fClean.some((f) => f.id === 'sec-hosts-ok' && f.verdictTag === 'pass'),
        true,
        `${target.platform} clean hosts must emit sec-hosts-ok`
      );

      // Suspicious hosts
      const suspRes = spawnSync(target.runner, [target.script], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: `${mockBin}:${process.env.PATH}`,
          CHECKER_HOSTS_FILE: suspiciousHostsFile,
          DISPLAY: '',
          WAYLAND_DISPLAY: '',
        },
        timeout: 5000,
      });
      assert.equal(suspRes.status, 0, suspRes.stderr);
      const { payload: pSusp, findings: fSusp } = validateJsonThroughApp(
        suspRes.stdout,
        target.osPlatform,
        target.platform,
        target.source
      );
      assert.equal(pSusp.security.hostsChecked, true);
      assert.equal(pSusp.security.hostsStatus, 'suspicious');
      assert.equal(pSusp.security.hostsAppleBlocked, true);
      assert.equal(pSusp.security.blockedDomains.includes('mdmenrollment.apple.com'), true);
      assert.equal(
        pSusp.security.suspiciousHostsEntries.includes('custom-sinkhole.example.com'),
        true
      );
      assert.equal(
        fSusp.some((f) => f.id === 'sec-hosts-bypass' && f.verdictTag === 'fail'),
        true,
        `${target.platform} suspicious hosts must emit sec-hosts-bypass`
      );

      // Unreadable / missing hosts
      const unreadRes = spawnSync(target.runner, [target.script], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: `${mockBin}:${process.env.PATH}`,
          CHECKER_HOSTS_FILE: missingHostsFile,
          DISPLAY: '',
          WAYLAND_DISPLAY: '',
        },
        timeout: 5000,
      });
      assert.equal(unreadRes.status, 0, unreadRes.stderr);
      const { payload: pUnread, findings: fUnread } = validateJsonThroughApp(
        unreadRes.stdout,
        target.osPlatform,
        target.platform,
        target.source
      );
      assert.equal(pUnread.security.hostsChecked, false);
      assert.equal(pUnread.security.hostsStatus, 'unreadable');
      assert.deepEqual(pUnread.security.suspiciousHostsEntries, []);
      assert.equal(
        fUnread.some((f) => f.id === 'sec-hosts-unreadable' && f.verdictTag === 'na'),
        true,
        `${target.platform} unreadable hosts must emit sec-hosts-unreadable`
      );
    }
  });

  test('2nd-checker-macos.sh executes directly and with mocked PATH (SPNVMe, SPStorage, diskutil fallbacks)', () => {
    // 1. Direct execution on Linux (graceful fallback when macOS tools are absent)
    const directRes = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(directRes.status, 0, `Direct macOS script run failed: ${directRes.stderr}`);
    assert.match(directRes.stderr, /\[2ndcheck\.app\]/);
    JSON.parse(directRes.stdout);

    // 2. Mocked SPNVMeDataType + full macOS tools
    const binNvme = makeTempDir('mock-mac-nvme-');
    writeExecutable(
      binNvme,
      'system_profiler',
      `#!/usr/bin/env bash
case "$1" in
  SPHardwareDataType)
    cat <<'OUT'
      Model Name: MacBook Pro
      Model Identifier: Mac14,9
      Chip: Apple M2 Pro
      Memory: 16 GB
      Serial Number (system): C02TEST12345
OUT
    ;;
  SPPowerDataType)
    cat <<'OUT'
      Cycle Count: 110
      Condition: Normal
      Maximum Capacity: 95%
      Wattage (W): 67
OUT
    ;;
  SPNVMeDataType)
    cat <<'OUT'
      Model: APPLE SSD AP0512Z
      Capacity: 500.28 GB
      S.M.A.R.T. status: Verified
OUT
    ;;
esac
`
    );
    writeExecutable(binNvme, 'sw_vers', '#!/usr/bin/env bash\necho "15.3.1"\n');
    writeExecutable(
      binNvme,
      'profiles',
      '#!/usr/bin/env bash\necho "Enrolled via DEP: No"\necho "MDM enrollment: No"\n'
    );
    writeExecutable(
      binNvme,
      'csrutil',
      '#!/usr/bin/env bash\necho "System Integrity Protection status: enabled."\n'
    );
    writeExecutable(
      binNvme,
      'ioreg',
      '#!/usr/bin/env bash\necho \'"DesignCapacity" = 6075\'\necho \'"AppleRawMaxCapacity" = 5771\'\necho \'"IsCharging" = Yes\'\n'
    );
    writeExecutable(binNvme, 'pbcopy', '#!/usr/bin/env bash\ncat >/dev/null\n');

    const nvmeRes = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binNvme}:${process.env.PATH}` },
    });
    assert.equal(nvmeRes.status, 0, nvmeRes.stderr);
    const { payload: pNvme, findings: fNvme } = validateJsonThroughApp(
      nvmeRes.stdout,
      'mac',
      'macos',
      'macos-script'
    );
    assert.equal(pNvme.device.modelName, 'MacBook Pro');
    assert.equal(pNvme.storage.smartStatus, 'Verified');
    assert.equal(pNvme.battery.cycleCount, 110);
    assert.equal(pNvme.battery.maxCapacityPct, 95);
    assert.equal(pNvme.security.depEnrolled, false);
    assert.equal(pNvme.security.mdmEnrolled, false);
    assert.equal(
      fNvme.some((f) => f.id === 'sec-hosts-ok' || f.id === 'sec-hosts-bypass'),
      true
    );

    // 3. Mocked SPStorageDataType fallback (SPNVMeDataType empty)
    const binStorage = makeTempDir('mock-mac-storage-');
    fs.copyFileSync(path.join(binNvme, 'sw_vers'), path.join(binStorage, 'sw_vers'));
    fs.chmodSync(path.join(binStorage, 'sw_vers'), 0o755);
    fs.copyFileSync(path.join(binNvme, 'profiles'), path.join(binStorage, 'profiles'));
    fs.chmodSync(path.join(binStorage, 'profiles'), 0o755);
    fs.copyFileSync(path.join(binNvme, 'csrutil'), path.join(binStorage, 'csrutil'));
    fs.chmodSync(path.join(binStorage, 'csrutil'), 0o755);
    fs.copyFileSync(path.join(binNvme, 'ioreg'), path.join(binStorage, 'ioreg'));
    fs.chmodSync(path.join(binStorage, 'ioreg'), 0o755);
    writeExecutable(
      binStorage,
      'system_profiler',
      `#!/usr/bin/env bash
case "$1" in
  SPHardwareDataType)
    echo "      Model Name: MacBook Pro (Intel)"
    echo "      Model Identifier: MacBookPro16,1"
    echo "      Processor Name: 2.6 GHz 6-Core Intel Core i7"
    echo "      Memory: 16 GB"
    echo "      Serial Number (system): C02INTEL999"
    ;;
  SPPowerDataType)
    echo "      Cycle Count: 320"
    echo "      Condition: Normal"
    ;;
  SPStorageDataType)
    echo "      Device Name: APPLE SSD AP1024N"
    echo "      Capacity: 1 TB"
    echo "      S.M.A.R.T. Status: Verified"
    ;;
esac
`
    );

    const storageRes = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binStorage}:${process.env.PATH}` },
    });
    assert.equal(storageRes.status, 0, storageRes.stderr);
    const { payload: pStorage } = validateJsonThroughApp(
      storageRes.stdout,
      'mac',
      'macos',
      'macos-script'
    );
    assert.equal(pStorage.storage.mediaName, 'APPLE SSD AP1024N');
    assert.equal(pStorage.storage.capacityRaw, '1 TB');
    assert.equal(pStorage.storage.smartStatus, 'Verified');

    // 4. Mocked diskutil fallback (both SPNVMeDataType and SPStorageDataType empty)
    const binDiskutil = makeTempDir('mock-mac-diskutil-');
    fs.copyFileSync(path.join(binStorage, 'sw_vers'), path.join(binDiskutil, 'sw_vers'));
    fs.chmodSync(path.join(binDiskutil, 'sw_vers'), 0o755);
    fs.copyFileSync(path.join(binStorage, 'profiles'), path.join(binDiskutil, 'profiles'));
    fs.chmodSync(path.join(binDiskutil, 'profiles'), 0o755);
    fs.copyFileSync(path.join(binStorage, 'csrutil'), path.join(binDiskutil, 'csrutil'));
    fs.chmodSync(path.join(binDiskutil, 'csrutil'), 0o755);
    fs.copyFileSync(path.join(binStorage, 'ioreg'), path.join(binDiskutil, 'ioreg'));
    fs.chmodSync(path.join(binDiskutil, 'ioreg'), 0o755);
    writeExecutable(
      binDiskutil,
      'system_profiler',
      `#!/usr/bin/env bash
if [ "$1" = "SPHardwareDataType" ]; then
  echo "      Model Name: iMac"
  echo "      Model Identifier: iMac20,1"
  echo "      Serial Number (system): C02IMAC001"
fi
`
    );
    writeExecutable(
      binDiskutil,
      'diskutil',
      `#!/usr/bin/env bash
echo "   Device / Media Name:     APPLE SATA SSD"
echo "   Disk Size:               512.1 GB (512110190592 Bytes)"
echo "   SMART Status:            Verified"
`
    );

    const diskutilRes = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binDiskutil}:${process.env.PATH}` },
    });
    assert.equal(diskutilRes.status, 0, diskutilRes.stderr);
    const { payload: pDiskutil } = validateJsonThroughApp(
      diskutilRes.stdout,
      'mac',
      'macos',
      'macos-script'
    );
    assert.equal(pDiskutil.storage.mediaName, 'APPLE SATA SSD');
    assert.equal(pDiskutil.storage.capacityRaw, '512.1 GB');
    assert.equal(pDiskutil.storage.smartStatus, 'Verified');
  });

  test('2nd-checker-ios.sh handles connected single-line & multi-line plist and exits non-zero when disconnected or untrusted', () => {
    // 1. Disconnected
    const binDisconn = makeTempDir('mock-ios-disconn-');
    writeExecutable(binDisconn, 'idevice_id', '#!/usr/bin/env bash\nexit 0\n');
    writeExecutable(binDisconn, 'ideviceinfo', '#!/usr/bin/env bash\nexit 1\n');

    const disconnRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binDisconn}:${process.env.PATH}` },
    });
    assert.notEqual(disconnRes.status, 0);
    assert.equal(disconnRes.stdout.trim(), '');
    assert.match(disconnRes.stderr, /\[2ndcheck\.app\]/);

    // 2. Untrusted / locked
    const binUntrusted = makeTempDir('mock-ios-untrusted-');
    writeExecutable(binUntrusted, 'idevice_id', '#!/usr/bin/env bash\necho "00008120-TESTUDID"\n');
    writeExecutable(binUntrusted, 'ideviceinfo', '#!/usr/bin/env bash\nexit 1\n');

    const untrustedRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binUntrusted}:${process.env.PATH}` },
    });
    assert.notEqual(untrustedRes.status, 0);
    assert.equal(untrustedRes.stdout.trim(), '');
    assert.match(untrustedRes.stderr, /\[2ndcheck\.app\]/);

    // 3. Connected with single-line XML plist
    const binSingle = makeTempDir('mock-ios-single-');
    writeExecutable(binSingle, 'idevice_id', '#!/usr/bin/env bash\necho "00008120-SINGLE"\n');
    writeExecutable(
      binSingle,
      'ideviceinfo',
      `#!/usr/bin/env bash
if [ "$1" = "-u" ]; then shift 2; fi
if [ "$1" = "-k" ]; then
  case "$2" in
    ProductType) echo "iPhone15,2" ;;
    DeviceName) echo "iPhone 14 Pro" ;;
    SerialNumber) echo "F2LTESTIOS1" ;;
    ProductVersion) echo "18.1" ;;
    CPUArchitecture) echo "arm64e" ;;
  esac
elif [ "$1" = "-q" ] && [ "$2" = "com.apple.disk_usage" ]; then
  echo "TotalDiskCapacity: 256000000000"
fi
`
    );
    writeExecutable(
      binSingle,
      'idevicediagnostics',
      '#!/usr/bin/env bash\necho "<dict><key>CycleCount</key><integer>210</integer><key>DesignCapacity</key><integer>3200</integer><key>NominalChargeCapacity</key><integer>2944</integer><key>IsCharging</key><true/></dict>"\n'
    );

    const singleRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binSingle}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
    });
    assert.equal(singleRes.status, 0, singleRes.stderr);
    const { payload: pSingle } = validateJsonThroughApp(
      singleRes.stdout,
      'ios',
      'ios',
      'ios-script'
    );
    assert.equal(pSingle.device.modelName, 'iPhone 14 Pro');
    assert.equal(pSingle.battery.cycleCount, 210);
    assert.equal(pSingle.battery.designCapacityMah, 3200);
    assert.equal(pSingle.battery.maxCapacityMah, 2944);
    assert.equal(pSingle.battery.maxCapacityPct, 92);
    assert.equal(pSingle.battery.isCharging, true);
    assert.equal(pSingle.storage.capacityRaw, '256 GB');

    // 4. Connected with multi-line XML plist
    const binMulti = makeTempDir('mock-ios-multi-');
    fs.copyFileSync(path.join(binSingle, 'idevice_id'), path.join(binMulti, 'idevice_id'));
    fs.chmodSync(path.join(binMulti, 'idevice_id'), 0o755);
    fs.copyFileSync(path.join(binSingle, 'ideviceinfo'), path.join(binMulti, 'ideviceinfo'));
    fs.chmodSync(path.join(binMulti, 'ideviceinfo'), 0o755);
    writeExecutable(
      binMulti,
      'idevicediagnostics',
      `#!/usr/bin/env bash
cat <<'XML'
<plist version="1.0">
<dict>
  <key>CycleCount</key>
  <integer>180</integer>
  <key>DesignCapacity</key>
  <integer>4000</integer>
  <key>NominalChargeCapacity</key>
  <integer>3600</integer>
  <key>IsCharging</key>
  <true/>
</dict>
</plist>
XML
`
    );

    const multiRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binMulti}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
    });
    assert.equal(multiRes.status, 0, multiRes.stderr);
    const { payload: pMulti } = validateJsonThroughApp(multiRes.stdout, 'ios', 'ios', 'ios-script');
    assert.equal(pMulti.battery.cycleCount, 180);
    assert.equal(pMulti.battery.maxCapacityPct, 90);
    assert.equal(pMulti.battery.isCharging, true);
  });

  test('2nd-checker-android.sh handles connected device and exits non-zero when disconnected or unauthorized', () => {
    // 1. Disconnected
    const binDisconn = makeTempDir('mock-adb-disconn-');
    writeExecutable(
      binDisconn,
      'adb',
      '#!/usr/bin/env bash\necho "error: no devices/emulators found" >&2\nexit 1\n'
    );
    const disconnRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-android.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binDisconn}:${process.env.PATH}` },
    });
    assert.notEqual(disconnRes.status, 0);
    assert.equal(disconnRes.stdout.trim(), '');
    assert.match(disconnRes.stderr, /\[2ndcheck\.app\]/);

    // 2. Unauthorized
    const binUnauth = makeTempDir('mock-adb-unauth-');
    writeExecutable(
      binUnauth,
      'adb',
      '#!/usr/bin/env bash\nif [ "$1" = "get-state" ]; then echo "unauthorized"; fi\n'
    );
    const unauthRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-android.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binUnauth}:${process.env.PATH}` },
    });
    assert.notEqual(unauthRes.status, 0);
    assert.equal(unauthRes.stdout.trim(), '');
    assert.match(unauthRes.stderr, /\[2ndcheck\.app\]/);

    // 3. Connected
    const binConn = makeTempDir('mock-adb-conn-');
    writeExecutable(
      binConn,
      'adb',
      `#!/usr/bin/env bash
if [ "$1" = "get-state" ]; then
  echo "device"
elif [ "$1" = "get-serialno" ]; then
  echo "R5CXTEST001"
elif [ "$1" = "shell" ]; then
  shift
  case "$*" in
    "getprop ro.product.manufacturer") echo "Samsung" ;;
    "getprop ro.product.model") echo "Galaxy S24" ;;
    "getprop ro.product.device") echo "e1q" ;;
    "getprop ro.build.version.release") echo "14" ;;
    "getprop ro.soc.model") echo "SM8650" ;;
    "cat /proc/meminfo") echo "MemTotal:       8192000 kB" ;;
    "nproc") echo "8" ;;
    "dumpsys battery")
      echo "  status: 2"
      echo "  health: 2"
      echo "  level: 45"
      echo "  Cycle count: 95"
      echo "  mSavedBatteryAsoc: 96"
      ;;
    "df -k /data")
      echo "Filesystem 1K-blocks Used Available Use% Mounted on"
      echo "/dev/block/dm-5 240000000 50000000 190000000 21% /data"
      ;;
  esac
fi
`
    );

    const connRes = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-android.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binConn}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
    });
    assert.equal(connRes.status, 0, connRes.stderr);
    const { payload: pAndroid } = validateJsonThroughApp(
      connRes.stdout,
      'android',
      'android',
      'android-script'
    );
    assert.equal(pAndroid.device.modelName, 'Samsung Galaxy S24');
    assert.equal(pAndroid.battery.cycleCount, 95);
    assert.equal(pAndroid.battery.maxCapacityPct, 96); // Not level: 45!
    assert.equal(pAndroid.battery.condition, 'Good');
    assert.equal(pAndroid.battery.isCharging, true);
  });

  test('Regression: 2nd-checker-macos.sh preserves quotes, backslashes, tabs, and colons in JSON', () => {
    const binEsc = makeTempDir('mock-mac-escape-');
    writeExecutable(
      binEsc,
      'system_profiler',
      `#!/usr/bin/env bash
case "$1" in
  SPHardwareDataType)
    printf '      Model Name: MacBook "Pro" \\\\ Test\\t1\\n'
    printf '      Model Identifier: Mac14,9\\n'
    printf '      Chip: Apple M2: Ultra\\n'
    printf '      Memory: 64 GB\\n'
    printf '      Serial Number (system): C02\\\\"ABC\\n'
    ;;
  SPPowerDataType)
    printf '      Cycle Count: 12\\n      Condition: Normal\\n'
    ;;
  SPNVMeDataType)
    printf '      Model: APPLE SSD AP1024Z\\n      Capacity: 1 TB\\n      S.M.A.R.T. status: Verified\\n'
    ;;
esac
`
    );
    writeExecutable(binEsc, 'sw_vers', '#!/usr/bin/env bash\necho "15.3.1"\n');
    writeExecutable(binEsc, 'profiles', '#!/usr/bin/env bash\necho "Enrolled via DEP: No"\n');
    writeExecutable(binEsc, 'csrutil', '#!/usr/bin/env bash\necho "enabled"\n');
    writeExecutable(binEsc, 'ioreg', '#!/usr/bin/env bash\nexit 0\n');

    const res = spawnSync('zsh', [path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${binEsc}:${process.env.PATH}` },
    });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.device.modelName, 'MacBook "Pro" \\ Test\t1');
    assert.equal(parsed.device.chipOrCpu, 'Apple M2: Ultra');
    assert.equal(parsed.device.serialNumber, 'C02\\"ABC');
  });

  test('Regression: 2nd-checker-windows.ps1 MDMUrl regex uses horizontal whitespace and does not match across newlines', () => {
    const ps1 = fs.readFileSync(path.join(DOWNLOADS_DIR, '2nd-checker-windows.ps1'), 'utf8');
    const mdmMatch = ps1.match(/\$dsregOut\s+-match\s+'([^']*MDMUrl[^']*)'/);
    assert.ok(mdmMatch, 'Expected $dsregOut -match regex for MDMUrl');
    const patternRaw = mdmMatch[1];
    assert.doesNotMatch(
      patternRaw,
      /MDMUrl\\s\*:\\s\*\\S\+/,
      'MDMUrl regex must not use \\s*:\\s*\\S+ across newlines'
    );
    assert.match(patternRaw, /\[ \\t\]\*|\[\\t \]\*/, 'MDMUrl regex must use horizontal whitespace');

    const jsPattern = patternRaw.replace(/^\(\?[a-z]+\)/i, '');
    const re = new RegExp(jsPattern, 'im');
    assert.equal(
      re.test('    MDMUrl : \n    MDMTouUrl : https://example.com\n'),
      false,
      'Blank MDMUrl must not match next line MDMTouUrl'
    );
    assert.equal(
      re.test('    MDMUrl : https://mdm.example.com/enroll\n'),
      true,
      'Non-empty MDMUrl on same line must match'
    );
  });

  test('Regression: 2nd-checker-ios.sh passes -u <first-udid> when 2 devices exist and extracts first CycleCount from single-line plist', () => {
    const binIosReg = makeTempDir('mock-ios-reg-');
    writeExecutable(
      binIosReg,
      'idevice_id',
      '#!/usr/bin/env bash\necho "00008120-FIRSTUDID"\necho "00008120-SECONDUDID"\n'
    );
    writeExecutable(
      binIosReg,
      'ideviceinfo',
      `#!/usr/bin/env bash
if [ "$1" != "-u" ] || [ "$2" != "00008120-FIRSTUDID" ]; then
  echo "missing -u 00008120-FIRSTUDID" >&2
  exit 1
fi
shift 2
if [ "$1" = "-k" ]; then
  case "$2" in
    ProductType) echo "iPhone15,2" ;;
    DeviceName) echo "iPhone 14 Pro" ;;
    SerialNumber) echo "F2LREG001" ;;
    ProductVersion) echo "18.2" ;;
    CPUArchitecture) echo "arm64e" ;;
  esac
elif [ "$1" = "-q" ] && [ "$2" = "com.apple.disk_usage" ]; then
  echo "TotalDiskCapacity: 128000000000"
fi
`
    );
    writeExecutable(
      binIosReg,
      'idevicediagnostics',
      `#!/usr/bin/env bash
if [ "$1" != "-u" ] || [ "$2" != "00008120-FIRSTUDID" ]; then
  echo "missing -u 00008120-FIRSTUDID" >&2
  exit 1
fi
echo '<plist version="1.0"><dict><key>CycleCount</key><integer>312</integer><key>DesignCapacity</key><integer>3200</integer><key>NominalChargeCapacity</key><integer>2880</integer><key>IsCharging</key><false/><key>BatteryData</key><dict><key>CycleCount</key><integer>0</integer></dict></dict></plist>'
`
    );

    const res = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-ios.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binIosReg}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
    });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.battery.cycleCount, 312);
    assert.equal(parsed.battery.maxCapacityPct, 90);
  });

  test('Regression: 2nd-checker-android.sh avoids Bash 4+ lowercase expansion and ignores non-numeric nproc error output', () => {
    const androidScript = fs.readFileSync(
      path.join(DOWNLOADS_DIR, '2nd-checker-android.sh'),
      'utf8'
    );
    assert.doesNotMatch(
      androidScript,
      /\$\{[^}]+,,\}/,
      '2nd-checker-android.sh must not use Bash 4+ ${var,,} lowercase expansion'
    );

    const binAndReg = makeTempDir('mock-adb-reg-');
    writeExecutable(
      binAndReg,
      'adb',
      `#!/usr/bin/env bash
if [ "$1" = "get-state" ]; then
  echo "device"
elif [ "$1" = "get-serialno" ]; then
  echo "UNKNOWN"
elif [ "$1" = "shell" ]; then
  shift
  case "$*" in
    "getprop ro.product.manufacturer") echo "Google" ;;
    "getprop ro.product.model") echo "Pixel 8" ;;
    "getprop ro.product.device") echo "shiba" ;;
    "getprop ro.build.version.release") echo "15" ;;
    "getprop ro.soc.model") echo "Tensor G3" ;;
    "cat /proc/meminfo") echo "MemTotal:       8192000 kB" ;;
    "nproc") echo "sh: 1: nproc: not found" ;;
    "dumpsys battery") echo "  status: 3" ;;
    "df -k /data") echo "" ;;
  esac
fi
`
    );

    const res = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-android.sh')], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${binAndReg}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
    });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.device.serialNumber, '');
    assert.equal(parsed.device.logicalCores ?? null, null);
  });

  test('Regression: 2nd-checker-macos.sh handles comma-decimal locales and leading-zero SMART Percentage Used', () => {
    const locRes = spawnSync('locale', ['-a'], { encoding: 'utf8' });
    const installedLocales = locRes.status === 0 ? locRes.stdout.split(/\r?\n/).map((s) => s.trim()) : [];
    const commaLocale =
      [
        'en_DK.utf8',
        'en_DK.UTF-8',
        'de_DE.UTF-8',
        'de_DE.utf8',
        'fr_FR.UTF-8',
        'fr_FR.utf8',
      ].find((loc) => installedLocales.includes(loc)) ?? 'C.UTF-8';

    const macScripts = [
      { label: '2nd-checker-macos.sh', file: path.join(DOWNLOADS_DIR, '2nd-checker-macos.sh') },
      { label: 'scripts/macos-check.sh', file: path.join(SCRIPTS_DIR, 'macos-check.sh') },
    ];

    if (commaLocale === 'C.UTF-8') {
      const macContent = fs.readFileSync(macScripts[0].file, 'utf8');
      assert.match(
        macContent,
        /^\s*export\s+LC_(ALL|NUMERIC)=C\b/m,
        '2nd-checker-macos.sh must export LC_ALL=C or LC_NUMERIC=C when comma-decimal host locales are unavailable'
      );
    }

    const binMacLocale = makeTempDir('mock-mac-locale-');
    writeExecutable(
      binMacLocale,
      'sudo',
      `#!/usr/bin/env bash
if [ "$1" = "-v" ]; then exit 0; fi
if [ "$1" = "-n" ]; then shift; fi
exec "$@"
`
    );
    writeExecutable(
      binMacLocale,
      'smartctl',
      `#!/usr/bin/env bash
cat <<'OUT'
SMART overall-health self-assessment test result: PASSED
Percentage Used:                    05%
Data Units Written:                 25,000,000 [12.8 TB]
OUT
`
    );
    writeExecutable(
      binMacLocale,
      'system_profiler',
      `#!/usr/bin/env bash
if [ "$1" = "SPHardwareDataType" ]; then
  echo "      Model Name: MacBook Pro"
  echo "      Model Identifier: Mac14,9"
  echo "      Serial Number (system): C02LOCALE01"
fi
`
    );
    writeExecutable(binMacLocale, 'sw_vers', '#!/usr/bin/env bash\necho "15.3.1"\n');
    writeExecutable(
      binMacLocale,
      'profiles',
      '#!/usr/bin/env bash\necho "Enrolled via DEP: No"\necho "MDM enrollment: No"\n'
    );
    writeExecutable(binMacLocale, 'csrutil', '#!/usr/bin/env bash\necho "enabled"\n');
    writeExecutable(binMacLocale, 'ioreg', '#!/usr/bin/env bash\nexit 0\n');
    writeExecutable(binMacLocale, 'diskutil', '#!/usr/bin/env bash\nexit 0\n');

    for (const macScript of macScripts) {
      const res = spawnSync('zsh', [macScript.file], {
        encoding: 'utf8',
        input: 'y\n',
        env: {
          ...process.env,
          CHECKER_PROMPT_SUDO: '1',
          LC_ALL: commaLocale,
          LC_NUMERIC: commaLocale,
          PATH: `${binMacLocale}:${process.env.PATH}`,
        },
        timeout: 5000,
      });
      assert.equal(res.status, 0, `${macScript.label} failed: ${res.stderr}`);
      const parsed = JSON.parse(res.stdout);
      assert.equal(parsed.storage.percentageUsed, 5);
      assert.equal(parsed.storage.tbwTb, 12.8);

      const { payload } = validateJsonThroughApp(res.stdout, 'mac', 'macos', 'macos-script');
      assert.equal(payload.storage.percentageUsed, 5);
      assert.equal(payload.storage.tbwTb, 12.8);
    }
  });

  test('Regression: 2nd-checker-linux.sh parses nvme smart-log leading-zero percentage_used and parenthesized TBW without concatenation', () => {
    const binNvmeReg = makeTempDir('mock-linux-nvme-reg-');
    writeExecutable(
      binNvmeReg,
      'sudo',
      `#!/usr/bin/env bash
if [ "$1" = "-v" ]; then exit 0; fi
if [ "$1" = "-n" ]; then shift; fi
exec "$@"
`
    );
    writeExecutable(
      binNvmeReg,
      'lsblk',
      '#!/usr/bin/env bash\necho "nvme0n1 disk 512110190592 SAMSUNG MZVL2512HCJQ"\n'
    );
    writeExecutable(binNvmeReg, 'smartctl', '#!/usr/bin/env bash\nexit 1\n');
    writeExecutable(
      binNvmeReg,
      'nvme',
      `#!/usr/bin/env bash
cat <<'OUT'
Smart Log for NVME device:nvme0n1 namespace-id:ffffffff
critical_warning                    : 0x00
percentage_used                     : 05%
data_units_written                  : 25,000,000 (12.8 TB)
OUT
`
    );

    const res = spawnSync('bash', [path.join(DOWNLOADS_DIR, '2nd-checker-linux.sh')], {
      encoding: 'utf8',
      input: 'y\n',
      env: {
        ...process.env,
        CHECKER_PROMPT_SUDO: '1',
        PATH: `${binNvmeReg}:${process.env.PATH}`,
        DISPLAY: '',
        WAYLAND_DISPLAY: '',
      },
      timeout: 5000,
    });
    assert.equal(res.status, 0, res.stderr);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.storage.percentageUsed, 5);
    assert.equal(parsed.storage.tbwTb, 12.8);

    const { payload } = validateJsonThroughApp(res.stdout, 'unix', 'linux', 'linux-script');
    assert.equal(payload.storage.smartStatus, 'Passed');
    assert.equal(payload.storage.percentageUsed, 5);
    assert.equal(payload.storage.tbwTb, 12.8);
  });
});
