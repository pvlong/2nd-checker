import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { bundleWebEntry, bundleWebVirtual, WEB_ROOT } from './helpers/bundle.mjs';
import { createTestEnvironment } from './helpers/miniDom.mjs';

const require = createRequire(import.meta.url);
const React = require(path.join(WEB_ROOT, 'node_modules/react'));
const ReactDOMServer = require(path.join(WEB_ROOT, 'node_modules/react-dom/server'));
const ReactDOMClient = require(path.join(WEB_ROOT, 'node_modules/react-dom/client'));

let appBundle;
let sharedBundle;
let helperSubpathBundle;

const VALID_COMBINATIONS = [
  { category: 'desktop', platform: 'mac', expectedFile: '2nd-checker-macos.sh' },
  { category: 'desktop', platform: 'win', expectedFile: '2nd-checker-windows.ps1' },
  { category: 'desktop', platform: 'unix', expectedFile: '2nd-checker-linux.sh' },
  { category: 'laptop', platform: 'mac', expectedFile: '2nd-checker-macos.sh' },
  { category: 'laptop', platform: 'win', expectedFile: '2nd-checker-windows.ps1' },
  { category: 'laptop', platform: 'unix', expectedFile: '2nd-checker-linux.sh' },
  { category: 'phone', platform: 'ios', expectedFile: '2nd-checker-ios.sh' },
  { category: 'phone', platform: 'android', expectedFile: '2nd-checker-android.sh' },
];

const EXPECTED_SLOGANS = {
  vi: 'Công cụ hỗ trợ kiểm tra thiết bị cũ',
  en: 'Pre-owned device inspection assistant',
  ja: '中古デバイスの点検サポートツール',
  ko: '중고 기기 점검 지원 도구',
};

const EXPECTED_RESET_LABELS = {
  vi: 'Dữ liệu mới',
  en: 'New Data',
  ja: '新規データ',
  ko: '새 데이터',
};

const EXPECTED_COMPILE_LABELS = {
  vi: '3. Tổng hợp kết quả',
  en: '3. Compile Report',
  ja: '3. 結果を集計する',
  ko: '3. 결과 종합하기',
};

const EXPECTED_RECHECK_LABELS = {
  vi: 'Kiểm tra lại',
  en: 'Re-check',
  ja: '再検査する',
  ko: '다시 검사',
};

const EXPECTED_VERDICTS = {
  vi: { pass: 'Đạt', fail: 'Không đạt', na: 'Chưa đủ thông tin kiểm chứng' },
  en: { pass: 'Pass', fail: 'Fail', na: 'Insufficient information to verify' },
  ja: { pass: '合格', fail: '不合格', na: '検証情報が不足しています' },
  ko: { pass: '합격', fail: '불합격', na: '검증 정보 부족' },
};

const FORBIDDEN_NEGOTIATION_PATTERNS = [
  /thương lượng giá/i,
  /trừ vào giá mua/i,
  /tính chi phí/i,
  /không nên mua/i,
  /có thể mua/i,
  /kiểm tra máy mới/i,
  /negotiate price/i,
  /discount/i,
  /factor this into the price/i,
  /replacement cost/i,
  /do not buy/i,
  /safe to buy/i,
  /価格交渉/i,
  /値引き交渉/i,
  /購入しないでください/i,
  /購入可能/i,
  /가격 협상/i,
  /가격 조정/i,
  /구매하지 마세요/i,
  /구매 가능/i,
  /verdictSkip/i,
  /verdictNegotiate/i,
  /verdictBuy/i,
];

function collectStrings(value, out = []) {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const v of Object.values(value)) collectStrings(v, out);
  }
  return out;
}

before(async () => {
  appBundle = await bundleWebEntry('src/App.tsx');
  sharedBundle = await bundleWebVirtual(`
    export { I18nContext, TRANSLATIONS, SUPPORTED_LANGUAGES, getTranslations } from './src/i18n/index.ts';
    export { DeepImportPanel } from './src/components/DeepImportPanel.tsx';
    export { ChecklistWorkspace } from './src/components/ChecklistWorkspace.tsx';
    export { LiveReport } from './src/components/LiveReport.tsx';
    export {
      getChecklistForDevice,
      deriveAutoStepVerdicts,
      getDisabledChecklistStepIds,
      resolveHostsSubcheck,
    } from './src/data/macChecklist.ts';
    export { analyzePayload, computeVerdict, parseInspectionJson, DEMO_MACOS_PAYLOAD } from './src/lib/payloadAnalyzer.ts';
    export { loadSession, createEmptySession } from './src/lib/storage.ts';
    export { getLevel1 } from './src/data/deviceCatalog.ts';
  `);
  helperSubpathBundle = await bundleWebEntry('src/components/HelperDownloadCard.tsx', {
    baseUrl: '/subpath/',
  });
});

after(() => {
  appBundle?.cleanup();
  sharedBundle?.cleanup();
  helperSubpathBundle?.cleanup();
});

describe('HTML metadata, i18n objectivity, and analyzer contracts', () => {
  test('web/index.html contains 2ndcheck.app domain, metadata, and Vietnamese slogan', () => {
    const indexHtml = fs.readFileSync(path.join(WEB_ROOT, 'index.html'), 'utf8');
    assert.match(
      indexHtml,
      /<title>2ndcheck\.app — Công cụ hỗ trợ kiểm tra thiết bị cũ<\/title>/
    );
    assert.match(
      indexHtml,
      /<meta[\s\S]*name="description"[\s\S]*content="2ndcheck\.app — Công cụ hỗ trợ kiểm tra thiết bị cũ/
    );
    assert.match(indexHtml, /<link\s+rel="canonical"\s+href="https:\/\/2ndcheck\.app\/"\s*\/>/);
    assert.match(
      indexHtml,
      /<meta\s+property="og:url"\s+content="https:\/\/2ndcheck\.app\/"\s*\/>/
    );
  });

  test('Zero price-negotiation or purchase-advice wording exists in locales, payloadAnalyzer.ts, or LiveReport.tsx', () => {
    const filesToScan = [
      'src/i18n/locales/vi.ts',
      'src/i18n/locales/en.ts',
      'src/i18n/locales/ja.ts',
      'src/i18n/locales/ko.ts',
      'src/lib/payloadAnalyzer.ts',
      'src/components/LiveReport.tsx',
    ];

    for (const rel of filesToScan) {
      const content = fs.readFileSync(path.join(WEB_ROOT, rel), 'utf8');
      for (const pattern of FORBIDDEN_NEGOTIATION_PATTERNS) {
        assert.doesNotMatch(
          content,
          pattern,
          `Forbidden negotiation/advice pattern ${pattern} found in ${rel}`
        );
      }
    }

    const { TRANSLATIONS, SUPPORTED_LANGUAGES } = sharedBundle.mod;
    assert.deepEqual(
      SUPPORTED_LANGUAGES.map((l) => ({ code: l.code, flagCode: l.flagCode })),
      [
        { code: 'vi', flagCode: 'VN' },
        { code: 'en', flagCode: 'US' },
        { code: 'ja', flagCode: 'JP' },
        { code: 'ko', flagCode: 'KR' },
      ]
    );

    for (const [lang, t] of Object.entries(TRANSLATIONS)) {
      const strings = collectStrings(t);
      for (const s of strings) {
        for (const pattern of FORBIDDEN_NEGOTIATION_PATTERNS) {
          assert.doesNotMatch(s, pattern, `Locale ${lang} matched forbidden pattern ${pattern}: ${s}`);
        }
      }

      // Objective verdict labels across all sections
      const expected = EXPECTED_VERDICTS[lang];
      assert.deepEqual(t.verdictTags, expected);
      assert.equal(t.checklist.markPass, expected.pass);
      assert.equal(t.checklist.markFail, expected.fail);
      assert.equal(t.checklist.markNa, expected.na);
      assert.equal(t.analyzer.verdictPassLabel, expected.pass);
      assert.equal(t.analyzer.verdictFailLabel, expected.fail);
      assert.equal(t.analyzer.verdictInsufficientLabel, expected.na);
      assert.equal(t.report.countPass, expected.pass);
      assert.equal(t.report.countFail, expected.fail);
      assert.equal(t.report.countNa, expected.na);

      for (const [stepId, stepText] of Object.entries(t.checklist.steps)) {
        assert.ok(
          stepText.passSentence.startsWith(expected.pass),
          `${lang}.${stepId}.passSentence must start with "${expected.pass}"`
        );
        assert.ok(
          stepText.failSentence.startsWith(expected.fail),
          `${lang}.${stepId}.failSentence must start with "${expected.fail}"`
        );
        assert.ok(
          stepText.naSentence.startsWith(expected.na),
          `${lang}.${stepId}.naSentence must start with "${expected.na}"`
        );
        assert.ok(
          stepText.naWebBlockedSentence.startsWith(expected.na),
          `${lang}.${stepId}.naWebBlockedSentence must start with "${expected.na}"`
        );
      }

      assert.equal(t.app.brandSubtitle, EXPECTED_SLOGANS[lang]);
      assert.equal(t.app.newSession, EXPECTED_RESET_LABELS[lang]);
      assert.equal(t.app.compileReport, EXPECTED_COMPILE_LABELS[lang]);
      assert.equal(t.app.recheck, EXPECTED_RECHECK_LABELS[lang]);
      assert.equal('undo' in t.app, false, `${lang}.app.undo must be removed`);
      assert.ok(t.checklist.groupDividerLabel.length > 0);
      assert.ok(t.checklist.desktopOptional.note.length > 0);
      assert.ok(t.checklist.hostsSubcheck.title.length > 0);
      for (const plat of ['mac', 'win', 'unix']) {
        assert.ok(
          typeof t.checklist.downloadHelpers[plat].privilegeNote === 'string' &&
            t.checklist.downloadHelpers[plat].privilegeNote.length > 10,
          `${lang}.downloadHelpers.${plat}.privilegeNote must be populated`
        );
      }
      assert.ok(t.report.disclaimerTitle.length > 0);
      assert.ok(t.report.disclaimerBody.length > 40);
    }
  });

  test('analyzePayload and computeVerdict uphold objective verdict & platform security gating contracts', () => {
    const {
      analyzePayload,
      computeVerdict,
      parseInspectionJson,
      DEMO_MACOS_PAYLOAD,
      getTranslations,
      getChecklistForDevice,
      deriveAutoStepVerdicts,
      getDisabledChecklistStepIds,
    } = sharedBundle.mod;

    const t = getTranslations('vi');
    const macChecklist = getChecklistForDevice('laptop', 'mac', t);

    // 1. Untested checklist -> insufficient
    const insuffVerdict = computeVerdict(macChecklist, {}, [], t);
    assert.equal(insuffVerdict.level, 'insufficient');
    assert.equal(insuffVerdict.label, 'Chưa đủ thông tin kiểm chứng');

    // 2. All steps passed, no critical findings -> pass
    const allPassSteps = Object.fromEntries(
      macChecklist.map((s) => [s.id, { status: 'pass', note: '' }])
    );
    const passVerdict = computeVerdict(macChecklist, allPassSteps, [], t);
    assert.equal(passVerdict.level, 'pass');
    assert.equal(passVerdict.label, 'Đạt');

    // 3. Critical finding (DEMO_MACOS_PAYLOAD has hostsAppleBlocked: true) -> fail
    const demoFindings = analyzePayload(DEMO_MACOS_PAYLOAD, t);
    const failVerdict = computeVerdict(macChecklist, allPassSteps, demoFindings, t);
    assert.equal(failVerdict.level, 'fail');
    assert.equal(failVerdict.label, 'Không đạt');

    // 4. sec-hosts-ok is emitted ONLY for macOS
    const macCleanFindings = analyzePayload(
      {
        ...DEMO_MACOS_PAYLOAD,
        platform: 'macos',
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          sipEnabled: true,
        },
      },
      t
    );
    assert.equal(
      macCleanFindings.some((f) => f.id === 'sec-hosts-ok'),
      true,
      'macOS clean hosts must emit sec-hosts-ok'
    );

    const winCleanFindings = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'windows-script',
        platform: 'windows',
        collectedAt: '2026-12-19T14:00:00Z',
        device: { modelName: 'ThinkPad X1' },
        security: {
          depEnrolled: null,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          sipEnabled: null,
        },
      },
      t
    );
    assert.equal(
      winCleanFindings.some((f) => f.id === 'sec-hosts-ok'),
      false,
      'Windows with hostsAppleBlocked: false must NOT emit sec-hosts-ok'
    );

    // 5. Missing/undefined blockedDomains when hostsAppleBlocked is true must not throw
    const malformedBypassFindings = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'macos-script',
        platform: 'macos',
        collectedAt: '2026-12-19T14:00:00Z',
        device: { modelName: 'MacBook Pro' },
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: true,
          sipEnabled: true,
        },
      },
      t
    );
    assert.equal(
      malformedBypassFindings.some((f) => f.id === 'sec-hosts-bypass'),
      true
    );

    // 6. Plain-text legacy fallback still parses cleanly
    const plainParsed = parseInspectionJson(
      'Model name: ThinkPad\nRAM: 16 GB\nDisk Health: Healthy',
      'unix',
      t
    );
    assert.equal(plainParsed.error, undefined);
    assert.equal(plainParsed.payload.device.ramRaw, '16 GB');

    // 7. Regression: substring negation checks in analyzePayload ("Unhealthy", "Not Verified", "Not Good")
    for (const badSmart of ['Unhealthy', 'Not Verified']) {
      const f = analyzePayload(
        {
          schemaVersion: '1.0',
          source: 'windows-script',
          platform: 'windows',
          collectedAt: '2026-12-19T14:00:00Z',
          device: { modelName: 'Test PC' },
          storage: { mediaName: 'NVMe0', capacityRaw: '512 GB', smartStatus: badSmart },
        },
        t
      );
      assert.equal(
        f.some((item) => item.id === 'ssd-smart-fail' && item.verdictTag === 'fail'),
        true,
        `smartStatus "${badSmart}" must emit ssd-smart-fail`
      );
      assert.equal(
        f.some((item) => item.id === 'ssd-smart-ok'),
        false,
        `smartStatus "${badSmart}" must NOT emit ssd-smart-ok`
      );
    }

    const badBatFindings = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'linux-script',
        platform: 'linux',
        collectedAt: '2026-12-19T14:00:00Z',
        device: { modelName: 'Test Laptop' },
        battery: {
          cycleCount: 50,
          maxCapacityPct: 95,
          designCapacityMah: null,
          maxCapacityMah: null,
          condition: 'Not Good',
          isCharging: false,
          chargerWatts: null,
        },
      },
      t
    );
    assert.equal(
      badBatFindings.some((item) => item.id === 'bat-cond' && item.verdictTag === 'fail'),
      true,
      'battery.condition "Not Good" must emit bat-cond fail'
    );

    // 8. Hosts inspection & deriveAutoStepVerdicts contracts across platforms
    const winHostsClean = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'windows-script',
        platform: 'windows',
        collectedAt: '2026-12-20T00:00:00Z',
        device: { modelName: 'ThinkPad X1' },
        security: {
          depEnrolled: null,
          mdmEnrolled: null,
          hostsAppleBlocked: false,
          blockedDomains: [],
          hostsChecked: true,
          hostsStatus: 'clean',
          suspiciousHostsEntries: [],
          sipEnabled: null,
        },
      },
      t
    );
    assert.equal(winHostsClean.some((f) => f.id === 'sec-hosts-ok' && f.verdictTag === 'pass'), true);
    assert.equal(
      deriveAutoStepVerdicts(winHostsClean)['mdm-security'],
      undefined,
      'deriveAutoStepVerdicts must NOT auto-pass mdm-security when Windows mdmEnrolled is null'
    );

    const linuxUnreadableHosts = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'linux-script',
        platform: 'linux',
        collectedAt: '2026-12-20T00:00:00Z',
        device: { modelName: 'Dell XPS' },
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          hostsChecked: false,
          hostsStatus: 'unreadable',
          suspiciousHostsEntries: [],
          sipEnabled: null,
        },
      },
      t
    );
    assert.equal(
      linuxUnreadableHosts.some((f) => f.id === 'sec-hosts-unreadable' && f.verdictTag === 'na'),
      true
    );
    assert.equal(
      deriveAutoStepVerdicts(linuxUnreadableHosts)['mdm-security'],
      undefined,
      'deriveAutoStepVerdicts must NOT auto-pass mdm-security when hostsStatus is unreadable'
    );

    const macCleanAll = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'macos-script',
        platform: 'macos',
        collectedAt: '2026-12-20T00:00:00Z',
        device: { modelName: 'MacBook Pro' },
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          hostsChecked: true,
          hostsStatus: 'clean',
          suspiciousHostsEntries: [],
          sipEnabled: true,
        },
      },
      t
    );
    assert.equal(deriveAutoStepVerdicts(macCleanAll)['mdm-security'], 'pass');

    const suspHostsFindings = analyzePayload(
      {
        schemaVersion: '1.0',
        source: 'windows-script',
        platform: 'windows',
        collectedAt: '2026-12-20T00:00:00Z',
        device: { modelName: 'Surface Laptop' },
        security: {
          depEnrolled: null,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: ['enrollment.manage.microsoft.com'],
          hostsChecked: true,
          hostsStatus: 'suspicious',
          suspiciousHostsEntries: ['enrollment.manage.microsoft.com'],
          sipEnabled: null,
        },
      },
      t
    );
    assert.equal(
      suspHostsFindings.some((f) => f.id === 'sec-hosts-bypass' && f.verdictTag === 'fail'),
      true
    );
    assert.equal(deriveAutoStepVerdicts(suspHostsFindings)['mdm-security'], 'fail');

    // 9. Desktop optional steps (camera & trackpad) excluded from verdict until enabled
    const desktopChecklist = getChecklistForDevice('desktop', 'win', t);
    const defaultDesktopDisabled = getDisabledChecklistStepIds('desktop', {});
    assert.equal(defaultDesktopDisabled.has('camera'), true);
    assert.equal(defaultDesktopDisabled.has('trackpad'), true);
    assert.equal(getDisabledChecklistStepIds('laptop', {}).size, 0);

    const desktopPassWithoutOptional = Object.fromEntries(
      desktopChecklist
        .filter((s) => !defaultDesktopDisabled.has(s.id))
        .map((s) => [s.id, { status: 'pass', note: '' }])
    );
    // Even if stale fail exists on disabled step, disabledStepIds excludes it
    desktopPassWithoutOptional.camera = { status: 'fail', note: '' };
    const desktopPassVerdict = computeVerdict(
      desktopChecklist,
      desktopPassWithoutOptional,
      [],
      t,
      defaultDesktopDisabled
    );
    assert.equal(desktopPassVerdict.level, 'pass');

    const cameraEnabledDisabled = getDisabledChecklistStepIds('desktop', { camera: true });
    assert.equal(cameraEnabledDisabled.has('camera'), false);
    assert.equal(cameraEnabledDisabled.has('trackpad'), true);
    const desktopInsuffWhenCameraEnabled = computeVerdict(
      desktopChecklist,
      Object.fromEntries(
        desktopChecklist
          .filter((s) => s.id !== 'camera' && s.id !== 'trackpad')
          .map((s) => [s.id, { status: 'pass', note: '' }])
      ),
      [],
      t,
      cameraEnabledDisabled
    );
    assert.equal(desktopInsuffWhenCameraEnabled.level, 'insufficient');
  });

  test('Regression: loadSession sanitizes corrupted deviceCategory/osPlatform and App renders safely', async () => {
    const env = createTestEnvironment();
    const container = env.document.createElement('div');
    env.document.body.appendChild(container);
    const root = ReactDOMClient.createRoot(container);
    const App = appBundle.mod.default;
    const { loadSession, getLevel1 } = sharedBundle.mod;

    try {
      // Case A: unknown category & platform
      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          language: 'en',
          deviceCategory: 'tablet',
          osPlatform: 'symbian',
          deepPayload: null,
          steps: {},
          toolMetrics: {},
        })
      );
      const sA = loadSession();
      assert.ok(['desktop', 'laptop', 'phone'].includes(sA.deviceCategory));
      assert.equal(getLevel1(sA.deviceCategory).allowedOs.includes(sA.osPlatform), true);

      // Case B: mismatched category/platform pair (phone + mac)
      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          language: 'vi',
          deviceCategory: 'phone',
          osPlatform: 'mac',
          deepPayload: null,
          steps: {},
          toolMetrics: {},
        })
      );
      const sB = loadSession();
      assert.equal(sB.deviceCategory, 'phone');
      assert.equal(getLevel1(sB.deviceCategory).allowedOs.includes(sB.osPlatform), true);

      // Case C: valid vs invalid reportSnapshot & desktopOptionalEnabled sanitization
      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          language: 'vi',
          deviceCategory: 'desktop',
          osPlatform: 'win',
          deepPayload: null,
          steps: {},
          toolMetrics: {},
          desktopOptionalEnabled: { camera: true, trackpad: 'invalid' },
          reportSnapshot: {
            generatedAt: '2026-12-20T04:00:00Z',
            deviceCategory: 'phone',
            osPlatform: 'mac', // invalid combo -> must reject snapshot
            deepPayload: null,
            steps: {},
            toolMetrics: {},
            desktopOptionalEnabled: {},
            passive: {
              isMac: false,
              isSafari: false,
              platform: 'linux',
              gpuRenderer: 'GPU',
              screenPhysical: '1920x1080',
              dpr: 1,
              cores: 8,
              coresCapped: false,
              userAgent: 'UA',
            },
          },
        })
      );
      const sC = loadSession();
      assert.deepEqual(sC.desktopOptionalEnabled, { camera: true });
      assert.equal(sC.reportSnapshot, null, 'Mismatched reportSnapshot must fall back to null');

      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          language: 'en',
          deviceCategory: 'desktop',
          osPlatform: 'win',
          deepPayload: null,
          steps: { screen: { status: 'pass', note: '' } },
          toolMetrics: {},
          desktopOptionalEnabled: { camera: true },
          reportSnapshot: {
            generatedAt: '2026-12-20T04:00:00Z',
            deviceCategory: 'desktop',
            osPlatform: 'win',
            deepPayload: null,
            steps: { screen: { status: 'pass', note: '' } },
            toolMetrics: {},
            desktopOptionalEnabled: { camera: true },
            passive: {
              isMac: false,
              isSafari: false,
              platform: 'windows',
              gpuRenderer: 'GPU',
              screenPhysical: '1920x1080',
              dpr: 1,
              cores: 8,
              coresCapped: false,
              userAgent: 'UA',
            },
          },
        })
      );
      const sD = loadSession();
      assert.equal(sD.reportSnapshot?.generatedAt, '2026-12-20T04:00:00Z');
      assert.equal(sD.reportSnapshot?.deviceCategory, 'desktop');

      env.localStorage.clear();

      await React.act(async () => {
        root.render(React.createElement(App));
      });
      assert.equal(env.document.getByTestId('brand-domain').textContent.trim(), '2ndcheck.app');
    } finally {
      await React.act(async () => {
        root.unmount();
      });
      env.restore();
    }
  });

  test('Regression: analyzePayload, loadSession, and App mount safely with malformed non-string deepPayload fields', async () => {
    const env = createTestEnvironment();
    const container = env.document.createElement('div');
    env.document.body.appendChild(container);
    let root = ReactDOMClient.createRoot(container);
    const App = appBundle.mod.default;
    const { analyzePayload, getTranslations, loadSession } = sharedBundle.mod;
    const t = getTranslations('vi');

    const malformedDeepPayload = {
      device: {},
      battery: { condition: 12345 },
      storage: { smartStatus: 999 },
    };

    try {
      // 1. Direct analyzePayload with non-string battery.condition and storage.smartStatus
      const directFindings = analyzePayload(
        {
          schemaVersion: '1.0',
          source: 'macos-script',
          platform: 'macos',
          collectedAt: '2026-12-20T04:00:00Z',
          ...malformedDeepPayload,
        },
        t
      );
      assert.ok(Array.isArray(directFindings));

      // 2. Corrupted localStorage deepPayload without reportSnapshot
      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          deviceCategory: 'laptop',
          osPlatform: 'mac',
          deepPayload: malformedDeepPayload,
          steps: {},
          toolMetrics: {},
        })
      );
      const sessionNoSnap = loadSession();
      assert.equal(sessionNoSnap.deviceCategory, 'laptop');
      assert.equal(sessionNoSnap.osPlatform, 'mac');

      await React.act(async () => {
        root.render(React.createElement(App));
      });
      assert.equal(env.document.getByTestId('brand-domain').textContent.trim(), '2ndcheck.app');

      // 3. Corrupted localStorage deepPayload both at root and inside reportSnapshot
      await React.act(async () => {
        root.unmount();
      });
      root = ReactDOMClient.createRoot(container);
      env.localStorage.setItem(
        '2nd-checker:v1',
        JSON.stringify({
          schemaVersion: 1,
          deviceCategory: 'laptop',
          osPlatform: 'mac',
          deepPayload: malformedDeepPayload,
          steps: {},
          toolMetrics: {},
          reportSnapshot: {
            generatedAt: '2026-12-20T04:00:00Z',
            deviceCategory: 'laptop',
            osPlatform: 'mac',
            deepPayload: malformedDeepPayload,
            steps: {},
            toolMetrics: {},
            desktopOptionalEnabled: {},
            passive: {
              isMac: true,
              isSafari: false,
              platform: 'macos',
              gpuRenderer: 'Apple GPU',
              screenPhysical: '1920x1080',
              dpr: 2,
              cores: 8,
              coresCapped: false,
              userAgent: 'UA',
            },
          },
        })
      );
      const sessionWithSnap = loadSession();
      assert.equal(sessionWithSnap.deviceCategory, 'laptop');

      await React.act(async () => {
        root.render(React.createElement(App));
      });
      assert.equal(env.document.getByTestId('brand-domain').textContent.trim(), '2ndcheck.app');
    } finally {
      await React.act(async () => {
        root.unmount();
      });
      env.restore();
    }
  });
});

describe('Rendered UI across all 8 device combinations x 4 languages (32 combinations)', () => {
  test('All 32 combinations render cleanly with zero unresolved tokens, valid download links, and top disclaimer panel', () => {
    const {
      TRANSLATIONS,
      I18nContext,
      getChecklistForDevice,
      getDisabledChecklistStepIds,
      computeVerdict,
      analyzePayload,
      DeepImportPanel,
      ChecklistWorkspace,
      LiveReport,
    } = sharedBundle.mod;

    const passive = {
      isMac: false,
      isSafari: false,
      platform: 'linux',
      gpuRenderer: 'Test GPU',
      gpuMasked: false,
      screenPhysical: '1920×1080 @1x',
      dpr: 1,
      cores: 8,
      coresCapped: false,
      userAgent: 'TestAgent',
    };

    for (const [lang, t] of Object.entries(TRANSLATIONS)) {
      for (const combo of VALID_COMBINATIONS) {
        const checklist = getChecklistForDevice(combo.category, combo.platform, t);
        const disabledStepIds = getDisabledChecklistStepIds(combo.category, {});
        const findings = analyzePayload(null, t);
        const verdict = computeVerdict(checklist, {}, findings, t, disabledStepIds);

        const ctxValue = { lang, t, setLang: () => {} };

        const detectHtml = ReactDOMServer.renderToStaticMarkup(
          React.createElement(
            I18nContext.Provider,
            { value: ctxValue },
            React.createElement(DeepImportPanel, {
              deviceCategory: combo.category,
              osPlatform: combo.platform,
              passive,
              payload: null,
              findings,
              onImport: () => {},
              onClearPayload: () => {},
            })
          )
        );

        const checklistHtml = ReactDOMServer.renderToStaticMarkup(
          React.createElement(
            I18nContext.Provider,
            { value: ctxValue },
            React.createElement(ChecklistWorkspace, {
              deviceCategory: combo.category,
              osPlatform: combo.platform,
              checklist,
              steps: {},
              findings,
              payload: null,
              toolMetrics: {},
              desktopOptionalEnabled: {},
              onToggleDesktopOptional: () => {},
              onUpdateStep: () => {},
              onToolMetric: () => {},
              onGoToDetect: () => {},
            })
          )
        );

        const reportHtml = ReactDOMServer.renderToStaticMarkup(
          React.createElement(
            I18nContext.Provider,
            { value: ctxValue },
            React.createElement(LiveReport, {
              deviceCategory: combo.category,
              osPlatform: combo.platform,
              passive,
              payload: null,
              findings,
              checklist,
              steps: {},
              toolMetrics: {},
              disabledStepIds,
              verdict,
              generatedAt: '2026-12-20T04:00:00Z',
            })
          )
        );

        for (const [tabName, html] of [
          ['detect', detectHtml],
          ['checklist', checklistHtml],
          ['report', reportHtml],
        ]) {
          assert.doesNotMatch(
            html,
            /\{\w+\}/,
            `Unresolved placeholder found in ${lang}/${combo.category}/${combo.platform}/${tabName}`
          );
          assert.doesNotMatch(
            html,
            />undefined<|\bundefined\b/,
            `Literal "undefined" found in ${lang}/${combo.category}/${combo.platform}/${tabName}`
          );
          assert.doesNotMatch(
            html,
            />\s*NaN\s*</,
            `Literal "NaN" found in ${lang}/${combo.category}/${combo.platform}/${tabName}`
          );
        }

        // Download link resolution in both detect & checklist tabs
        const expectedHref = `href="/downloads/${combo.expectedFile}"`;
        const expectedDownload = `download="${combo.expectedFile}"`;
        assert.ok(
          detectHtml.includes(expectedHref) && detectHtml.includes(expectedDownload),
          `DeepImportPanel missing ${expectedHref} for ${lang}/${combo.platform}`
        );
        assert.ok(
          checklistHtml.includes(expectedHref) && checklistHtml.includes(expectedDownload),
          `ChecklistWorkspace missing ${expectedHref} for ${lang}/${combo.platform}`
        );

        // LiveReport disclaimer MUST be the very first <section>
        const firstSectionMatch = reportHtml.match(/<section\b[^>]*>/);
        assert.ok(firstSectionMatch, `LiveReport missing <section> for ${lang}`);
        assert.ok(
          firstSectionMatch[0].includes('data-testid="report-disclaimer"'),
          `First <section> in LiveReport must have data-testid="report-disclaimer" (${lang}): ${firstSectionMatch[0]}`
        );
        assert.ok(reportHtml.includes(t.report.disclaimerTitle));
        assert.ok(reportHtml.includes(t.report.disclaimerBody));
        assert.doesNotMatch(reportHtml, />N\/A</, `Hardcoded N/A found in LiveReport (${lang})`);

        // Group divider <hr> in Tab 2
        assert.ok(
          checklistHtml.includes('data-testid="checklist-group-divider"') &&
            checklistHtml.includes('<hr') &&
            checklistHtml.includes(t.checklist.groupDividerLabel),
          `Missing <hr> group divider in ChecklistWorkspace (${lang}/${combo.category}/${combo.platform})`
        );

        // Privilege note & hosts sub-checkpoint for desktop/laptop OSes
        if (combo.platform === 'mac' || combo.platform === 'win' || combo.platform === 'unix') {
          assert.ok(
            detectHtml.includes('data-testid="helper-privilege-note"') &&
              checklistHtml.includes('data-testid="helper-privilege-note"'),
            `Missing helper-privilege-note for ${lang}/${combo.platform}`
          );
          assert.ok(
            checklistHtml.includes('data-testid="subcheck-mdm-hosts"') &&
              reportHtml.includes('data-testid="report-subcheck-mdm-hosts"'),
            `Missing hosts sub-checkpoint for ${lang}/${combo.platform}`
          );
        } else {
          assert.equal(detectHtml.includes('data-testid="helper-privilege-note"'), false);
          assert.equal(checklistHtml.includes('data-testid="subcheck-mdm-hosts"'), false);
          assert.equal(reportHtml.includes('data-testid="report-subcheck-mdm-hosts"'), false);
        }

        // Device-category optional controls
        if (combo.category === 'desktop') {
          assert.ok(checklistHtml.includes('data-testid="enable-optional-camera"'));
          assert.ok(checklistHtml.includes('data-testid="enable-optional-trackpad"'));
          assert.ok(checklistHtml.includes('data-testid="desktop-optional-note-camera"'));
          assert.ok(checklistHtml.includes('data-testid="desktop-optional-note-trackpad"'));
          assert.ok(checklistHtml.includes(t.checklist.desktopOptional.excludedBadge));
          assert.ok(checklistHtml.includes(t.checklist.desktopOptional.excludedSentence));
          assert.ok(reportHtml.includes(t.checklist.desktopOptional.excludedBadge));
        } else if (combo.category === 'phone') {
          assert.equal(checklistHtml.includes('data-testid="step-card-trackpad"'), false);
          assert.equal(checklistHtml.includes('data-testid="step-card-keyboard"'), false);
        }
      }
    }

    // Hosts sub-checkpoint renders clean, suspicious, and unreadable states in Tab 2 and Tab 3
    const viT = TRANSLATIONS.vi;
    for (const hostCase of [
      {
        status: 'clean',
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          hostsChecked: true,
          hostsStatus: 'clean',
          suspiciousHostsEntries: [],
          sipEnabled: true,
        },
        expectedSentence: viT.checklist.hostsSubcheck.cleanSentence,
        expectedTag: viT.verdictTags.pass,
      },
      {
        status: 'suspicious',
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: true,
          blockedDomains: ['mdmenrollment.apple.com'],
          hostsChecked: true,
          hostsStatus: 'suspicious',
          suspiciousHostsEntries: ['mdmenrollment.apple.com'],
          sipEnabled: true,
        },
        expectedDomain: 'mdmenrollment.apple.com',
        expectedTag: viT.verdictTags.fail,
      },
      {
        status: 'unreadable',
        security: {
          depEnrolled: false,
          mdmEnrolled: false,
          hostsAppleBlocked: false,
          blockedDomains: [],
          hostsChecked: false,
          hostsStatus: 'unreadable',
          suspiciousHostsEntries: [],
          sipEnabled: true,
        },
        expectedSentence: viT.checklist.hostsSubcheck.unreadableSentence,
        expectedTag: viT.verdictTags.na,
      },
    ]) {
      const payload = {
        schemaVersion: '1.0',
        source: 'macos-script',
        platform: 'macos',
        collectedAt: '2026-12-20T04:00:00Z',
        device: { modelName: 'MacBook Pro' },
        security: hostCase.security,
      };
      const findings = analyzePayload(payload, viT);
      const checklist = getChecklistForDevice('laptop', 'mac', viT);
      const verdict = computeVerdict(checklist, {}, findings, viT);
      const ctxValue = { lang: 'vi', t: viT, setLang: () => {} };

      const tab2 = ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          I18nContext.Provider,
          { value: ctxValue },
          React.createElement(ChecklistWorkspace, {
            deviceCategory: 'laptop',
            osPlatform: 'mac',
            checklist,
            steps: {},
            findings,
            payload,
            toolMetrics: {},
            desktopOptionalEnabled: {},
            onToggleDesktopOptional: () => {},
            onUpdateStep: () => {},
            onToolMetric: () => {},
            onGoToDetect: () => {},
          })
        )
      );
      const tab3 = ReactDOMServer.renderToStaticMarkup(
        React.createElement(
          I18nContext.Provider,
          { value: ctxValue },
          React.createElement(LiveReport, {
            deviceCategory: 'laptop',
            osPlatform: 'mac',
            passive,
            payload,
            findings,
            checklist,
            steps: {},
            toolMetrics: {},
            verdict,
            generatedAt: '2026-12-20T04:00:00Z',
          })
        )
      );

      for (const [label, html] of [
        ['Tab 2', tab2],
        ['Tab 3', tab3],
      ]) {
        assert.ok(html.includes(hostCase.expectedTag), `${label} missing ${hostCase.status} tag`);
        if (hostCase.expectedSentence) {
          assert.ok(
            html.includes(hostCase.expectedSentence),
            `${label} missing ${hostCase.status} sentence`
          );
        }
        if (hostCase.expectedDomain) {
          assert.ok(
            html.includes(hostCase.expectedDomain),
            `${label} missing suspicious domain ${hostCase.expectedDomain}`
          );
        }
      }
    }

    // Non-root BASE_URL check (/subpath/)
    const HelperDownloadCard = helperSubpathBundle.mod.HelperDownloadCard;
    const subpathHtml = ReactDOMServer.renderToStaticMarkup(
      React.createElement(
        I18nContext.Provider,
        { value: { lang: 'vi', t: viT, setLang: () => {} } },
        React.createElement(HelperDownloadCard, { osPlatform: 'mac' })
      )
    );
    assert.ok(
      subpathHtml.includes('href="/subpath/downloads/2nd-checker-macos.sh"'),
      `HelperDownloadCard must resolve BASE_URL: ${subpathHtml}`
    );
  });
});

describe('Interactive App controls: branding, language dropdown, desktop optional steps, and Tab 3 snapshot lock', () => {
  test('Renders 2ndcheck.app without Undo, supports desktop camera/trackpad opt-in, and enforces Tab 3 snapshot lock + re-check + reset', async () => {
    const env = createTestEnvironment();
    const container = env.document.createElement('div');
    env.document.body.appendChild(container);
    const root = ReactDOMClient.createRoot(container);
    const App = appBundle.mod.default;

    try {
      await React.act(async () => {
        root.render(React.createElement(App));
      });

      // 1. Initial branding, slogan, Reset, and removed Undo
      assert.equal(env.document.getByTestId('brand-domain').textContent.trim(), '2ndcheck.app');
      assert.equal(
        env.document.getByTestId('brand-slogan').textContent.trim(),
        'Công cụ hỗ trợ kiểm tra thiết bị cũ'
      );
      assert.equal(env.document.title, '2ndcheck.app — Công cụ hỗ trợ kiểm tra thiết bị cũ');
      assert.equal(env.document.documentElement.lang, 'vi');

      assert.equal(env.document.getByTestId('undo-btn'), null, 'undo-btn must be removed');
      const resetBtn = () => env.document.getByTestId('new-data-btn');
      assert.equal(resetBtn().textContent.trim(), 'Dữ liệu mới');

      // Initial landing gate: main is hidden and select-device-prompt is shown until user picks a device
      assert.ok(env.document.getByTestId('select-device-prompt'), 'Initial prompt must be shown');
      assert.equal(container.querySelector('main'), null, 'main must be hidden before device selection');
      assert.equal(env.document.getByTestId('l2-mac').disabled, true, 'Level 2 must be disabled before Level 1 selection');

      // Select Laptop to reveal main (lands on Tab 01: detect)
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-laptop'));
      });
      assert.equal(env.document.getByTestId('select-device-prompt'), null);
      assert.ok(container.querySelector('main'), 'main must be shown after device selection');
      assert.equal(container.querySelector('header').querySelector('nav'), null, 'nav must not be inside header');
      const mainNav = container.querySelector('main').querySelector('nav');
      assert.ok(mainNav, 'nav must be inside main');

      // Initial device selection must activate Tab 01 (detect) and mount DeepImportPanel
      const tabDetect = env.document.getByTestId('tab-detect');
      const tabChecklist = env.document.getByTestId('tab-checklist');
      assert.ok(
        tabDetect.getAttribute('aria-selected') === 'true' || tabDetect.className.includes('bg-sky-600'),
        'tab-detect must be active immediately after initial L1 device selection'
      );
      assert.equal(
        tabChecklist.getAttribute('aria-selected') === 'true' || tabChecklist.className.includes('bg-sky-600'),
        false,
        'tab-checklist must NOT be active immediately after initial L1 device selection'
      );
      assert.ok(
        env.document.getByTestId('load-demo-btn'),
        'DeepImportPanel must be mounted on Tab 01 immediately after L1 selection'
      );
      assert.equal(env.document.getByTestId('step-card-camera'), null);
      assert.equal(env.document.getByTestId('step-verdict-screen'), null);

      // Tab 3 starts disabled; compile-report-btn sits between tab-checklist and tab-report
      const navButtons = mainNav.querySelectorAll('button');
      assert.deepEqual(
        navButtons.map((b) => b.getAttribute('data-testid')),
        ['tab-detect', 'tab-checklist', 'compile-report-btn', 'tab-report']
      );
      assert.equal(env.document.getByTestId('tab-report').disabled, true);
      assert.equal(env.document.getByTestId('compile-report-btn').disabled, false);
      assert.equal(
        env.document.getByTestId('compile-report-btn').textContent.trim(),
        '3. Tổng hợp kết quả'
      );
      assert.equal(
        env.document.getByTestId('tab-report').textContent.trim(),
        'Báo cáo kết quả'
      );

      // Clicking disabled tab-report does not navigate to Tab 3
      await React.act(async () => {
        env.click(env.document.getByTestId('tab-report'));
      });
      assert.equal(env.document.getByTestId('report-disclaimer'), null);

      // 2. Language dropdown with country flags + Escape / outside click + live switch
      const switcher = env.document.getByTestId('language-switcher');
      assert.ok(switcher);
      assert.equal(env.document.getByTestId('language-dropdown-menu'), null);

      await React.act(async () => {
        env.click(env.document.getByTestId('language-dropdown-trigger'));
      });

      const menu = env.document.getByTestId('language-dropdown-menu');
      assert.ok(menu, 'Dropdown menu must open on trigger click');

      for (const code of ['vi', 'en', 'ja', 'ko']) {
        const opt = env.document.getByTestId(`lang-${code}`);
        assert.ok(opt, `Missing language option lang-${code}`);
        const svgs = opt.querySelectorAll('svg');
        assert.equal(svgs.length, 1, `lang-${code} must render an inline SVG country flag`);
      }

      // Verify Escape closes the dropdown
      await React.act(async () => {
        env.keyDown('Escape', env.document);
      });
      assert.equal(env.document.getByTestId('language-dropdown-menu'), null);

      // Open again and verify outside pointerdown closes it
      await React.act(async () => {
        env.click(env.document.getByTestId('language-dropdown-trigger'));
      });
      assert.ok(env.document.getByTestId('language-dropdown-menu'));
      await React.act(async () => {
        env.pointerDown(env.document.body);
      });
      assert.equal(env.document.getByTestId('language-dropdown-menu'), null);

      // Switch to EN, JA, KO, then back to VI
      for (const code of ['en', 'ja', 'ko', 'vi']) {
        await React.act(async () => {
          env.click(env.document.getByTestId('language-dropdown-trigger'));
        });
        await React.act(async () => {
          env.click(env.document.getByTestId(`lang-${code}`));
        });
        assert.equal(env.document.getByTestId('language-dropdown-menu'), null);
        assert.equal(env.document.documentElement.lang, code);
        assert.equal(
          env.document.getByTestId('brand-slogan').textContent.trim(),
          EXPECTED_SLOGANS[code]
        );
        assert.equal(env.document.title, `2ndcheck.app — ${EXPECTED_SLOGANS[code]}`);
        assert.equal(resetBtn().textContent.trim(), EXPECTED_RESET_LABELS[code]);
      }

      // 3. Navigate to Tab 02 (Checklist) before exercising checklist controls
      await React.act(async () => {
        env.click(env.document.getByTestId('tab-checklist'));
      });
      assert.ok(
        env.document.getByTestId('tab-checklist').getAttribute('aria-selected') === 'true' ||
          env.document.getByTestId('tab-checklist').className.includes('bg-sky-600'),
        'tab-checklist must become active after clicking it'
      );

      // Device-category camera & trackpad visibility + desktop opt-in checkboxes
      // Laptop (default): both camera and trackpad enabled without optional checkbox
      assert.ok(env.document.getByTestId('step-card-camera'));
      assert.ok(env.document.getByTestId('step-card-trackpad'));
      assert.equal(env.document.getByTestId('enable-optional-camera'), null);
      assert.equal(env.document.getByTestId('enable-optional-trackpad'), null);

      // Switch to Desktop PC: camera & trackpad dimmed/disabled by default AND sorted to bottom of web-runnable group
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-desktop'));
      });
      const webStepCards = env.document
        .getByTestId('web-runnable-group')
        .querySelectorAll('div')
        .map((el) => el.getAttribute('data-testid'))
        .filter((id) => typeof id === 'string' && id.startsWith('step-card-'));
      assert.deepEqual(
        webStepCards.slice(-2),
        ['step-card-trackpad', 'step-card-camera'],
        `Desktop optional steps (trackpad, camera) must be placed at the bottom of web-runnable group, got: ${webStepCards.join(', ')}`
      );
      const camCard = env.document.getByTestId('step-card-camera');
      const trkCard = env.document.getByTestId('step-card-trackpad');
      assert.ok(camCard.className.includes('opacity-60'), 'Desktop camera must be dimmed by default');
      assert.ok(trkCard.className.includes('opacity-60'), 'Desktop trackpad must be dimmed by default');
      assert.ok(env.document.getByTestId('desktop-optional-note-camera'));
      assert.ok(env.document.getByTestId('desktop-optional-note-trackpad'));
      assert.equal(env.document.getByTestId('enable-optional-camera').checked, false);
      assert.equal(env.document.getByTestId('enable-optional-trackpad').checked, false);
      assert.match(env.document.getByTestId('step-verdict-camera').textContent, /PC để bàn/);

      // Disabled camera cannot be expanded until checkbox is ticked
      await React.act(async () => {
        env.click(camCard.querySelector('button'));
      });
      assert.equal(env.document.getByTestId('mark-pass-camera'), null);

      // Check enable-optional-camera -> enables, allows expanding & grading
      await React.act(async () => {
        env.click(env.document.getByTestId('enable-optional-camera'));
      });
      assert.equal(env.document.getByTestId('enable-optional-camera').checked, true);
      assert.equal(
        env.document.getByTestId('step-card-camera').className.includes('opacity-60'),
        false
      );
      await React.act(async () => {
        env.click(env.document.getByTestId('step-card-camera').querySelector('button'));
      });
      assert.ok(env.document.getByTestId('mark-pass-camera'));
      await React.act(async () => {
        env.click(env.document.getByTestId('mark-pass-camera'));
      });
      assert.match(env.document.getByTestId('step-verdict-camera').textContent, /^Đạt:/);

      // Uncheck enable-optional-camera -> collapses and shows excluded sentence
      await React.act(async () => {
        env.click(env.document.getByTestId('enable-optional-camera'));
      });
      assert.equal(env.document.getByTestId('enable-optional-camera').checked, false);
      assert.equal(env.document.getByTestId('mark-pass-camera'), null);
      assert.match(env.document.getByTestId('step-verdict-camera').textContent, /PC để bàn/);

      // Switch to Phone: trackpad & keyboard hidden
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-phone'));
      });
      assert.equal(env.document.getByTestId('l2-ios').getAttribute('disabled'), null);
      assert.notEqual(env.document.getByTestId('l2-mac').getAttribute('disabled'), null);
      assert.equal(env.document.getByTestId('step-card-trackpad'), null);
      assert.equal(env.document.getByTestId('step-card-keyboard'), null);

      // Switch back to Laptop/Mac and mark screen as Pass
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-laptop'));
      });
      await React.act(async () => {
        env.click(env.document.getByTestId('mark-pass-screen'));
      });
      assert.match(env.document.getByTestId('step-verdict-screen').textContent, /^Đạt:/);

      // 4. Compile Report snapshot -> switches to Tab 3, locks Tab 1 / Tab 2 / TopLayerMenu
      await React.act(async () => {
        env.click(env.document.getByTestId('compile-report-btn'));
      });

      const mainSections = container.querySelector('main').querySelectorAll('section');
      assert.ok(mainSections.length >= 2);
      assert.equal(mainSections[0].getAttribute('data-testid'), 'report-disclaimer');
      assert.ok(env.document.getByTestId('report-snapshot-timestamp').textContent.trim().length > 0);
      assert.equal(env.document.getByTestId('tab-report').disabled, false);
      assert.equal(env.document.getByTestId('compile-report-btn').disabled, true);
      assert.equal(env.document.getByTestId('recheck-btn').textContent.trim(), 'Kiểm tra lại');

      // TopLayerMenu is locked
      assert.equal(env.document.getByTestId('l1-phone').disabled, true);
      assert.equal(env.document.getByTestId('l2-win').disabled, true);
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-phone'));
      });

      // Tab 1 is locked
      await React.act(async () => {
        env.click(env.document.getByTestId('tab-detect'));
      });
      assert.ok(env.document.getByTestId('locked-readonly-banner'));
      assert.equal(env.document.getByTestId('load-demo-btn').disabled, true);

      // Tab 2 is locked and omits interactive tool widgets
      await React.act(async () => {
        env.click(env.document.getByTestId('tab-checklist'));
      });
      assert.ok(env.document.getByTestId('locked-readonly-banner'));
      assert.equal(env.document.getByTestId('mark-pass-screen').disabled, true);
      assert.equal(env.document.getByTestId('mark-fail-screen').disabled, true);
      assert.equal(
        container
          .querySelectorAll('button')
          .some((b) => b.textContent.includes('Mở kiểm tra toàn màn hình')),
        false,
        'Interactive ScreenTest must not be mounted when locked'
      );
      await React.act(async () => {
        env.click(env.document.getByTestId('mark-fail-screen'));
      });
      assert.match(env.document.getByTestId('step-verdict-screen').textContent, /^Đạt:/);

      // Switch back to Tab 3 and verify language switcher stays active & translates frozen report
      await React.act(async () => {
        env.click(env.document.getByTestId('tab-report'));
      });
      await React.act(async () => {
        env.click(env.document.getByTestId('language-dropdown-trigger'));
      });
      await React.act(async () => {
        env.click(env.document.getByTestId('lang-en'));
      });
      assert.equal(env.document.documentElement.lang, 'en');
      assert.ok(
        env.document.getByTestId('report-disclaimer').textContent.includes('Disclaimer'),
        'Frozen report must translate into active language'
      );
      assert.equal(env.document.getByTestId('recheck-btn').textContent.trim(), 'Re-check');
      assert.match(env.document.getByTestId('report-row-screen').textContent, /Pass:/);

      // 5. Re-check unlocks Tab 1 & Tab 2, disables Tab 3, and preserves entered data
      await React.act(async () => {
        env.click(env.document.getByTestId('recheck-btn'));
      });
      assert.equal(env.document.getByTestId('locked-readonly-banner'), null);
      assert.equal(env.document.getByTestId('tab-report').disabled, true);
      assert.equal(env.document.getByTestId('compile-report-btn').disabled, false);
      assert.equal(env.document.getByTestId('l1-phone').disabled, false);
      assert.equal(env.document.getByTestId('mark-pass-screen').disabled, false);
      assert.match(env.document.getByTestId('step-verdict-screen').textContent, /^Pass:/);

      // 6. New Data resets all entered checks and returns to initial device-selection gate
      await React.act(async () => {
        env.click(resetBtn());
      });
      assert.ok(env.document.getByTestId('select-device-prompt'));
      assert.equal(container.querySelector('main'), null);
      await React.act(async () => {
        env.click(env.document.getByTestId('l1-laptop'));
      });
      assert.ok(
        env.document.getByTestId('tab-detect').getAttribute('aria-selected') === 'true' ||
          env.document.getByTestId('tab-detect').className.includes('bg-sky-600'),
        'Re-selecting a device after New Data reset must open Tab 01 (detect) by default'
      );
      assert.equal(
        env.document.getByTestId('tab-checklist').getAttribute('aria-selected') === 'true' ||
          env.document.getByTestId('tab-checklist').className.includes('bg-sky-600'),
        false,
        'tab-checklist must NOT be active after New Data reset + re-selection'
      );
      assert.ok(
        env.document.getByTestId('load-demo-btn'),
        'DeepImportPanel must be mounted after New Data reset + re-selection'
      );
      assert.equal(env.document.getByTestId('step-verdict-screen'), null);

      await React.act(async () => {
        env.click(env.document.getByTestId('tab-checklist'));
      });
      assert.match(
        env.document.getByTestId('step-verdict-screen').textContent,
        /^Insufficient information to verify:/
      );
      assert.equal(env.document.getByTestId('tab-report').disabled, true);
    } finally {
      await React.act(async () => {
        root.unmount();
      });
      env.restore();
    }
  });
});

describe('Desktop Native Scanner i18n (vi/en/ja/ko) & Tauri bridge states', () => {
  const REQUIRED_SCANNER_KEYS = [
    'title',
    'description',
    'scanDeviceBtn',
    'scanningBtn',
    'detectUsbBtn',
    'scanUsbBtn',
    'usbStateUnauthorized',
    'usbStateLocked',
    'noUsbDetected',
    'errorPrefix',
    'unknownError',
  ];

  const FORBIDDEN_EN_LITERALS_IN_NON_EN = [
    'Desktop Native Scanner',
    'Scan This Device',
    'Detect USB',
    'Scanning...',
    'Scan USB',
  ];

  test('All 4 locales define non-empty, objective detect.desktopScanner translations', () => {
    const { TRANSLATIONS } = sharedBundle.mod;

    for (const lang of ['vi', 'en', 'ja', 'ko']) {
      const ds = TRANSLATIONS[lang]?.detect?.desktopScanner;
      assert.ok(ds && typeof ds === 'object', `${lang}.detect.desktopScanner must exist`);
      for (const key of REQUIRED_SCANNER_KEYS) {
        assert.equal(typeof ds[key], 'string', `${lang}.detect.desktopScanner.${key} must be a string`);
        assert.ok(ds[key].trim().length > 0, `${lang}.detect.desktopScanner.${key} must be non-empty`);
        for (const pattern of FORBIDDEN_NEGOTIATION_PATTERNS) {
          assert.doesNotMatch(
            ds[key],
            pattern,
            `${lang}.detect.desktopScanner.${key} matched forbidden pattern ${pattern}`
          );
        }
      }
    }
  });

  test('Web mode without __TAURI_INTERNALS__ never renders desktop-native-scanner', async () => {
    const env = createTestEnvironment();
    const container = env.document.createElement('div');
    env.document.body.appendChild(container);
    const root = ReactDOMClient.createRoot(container);
    const { DeepImportPanel, I18nContext, getTranslations } = sharedBundle.mod;
    const t = getTranslations('en');

    try {
      delete env.window.__TAURI_INTERNALS__;
      await React.act(async () => {
        root.render(
          React.createElement(
            I18nContext.Provider,
            { value: { lang: 'en', t, setLang: () => {} } },
            React.createElement(DeepImportPanel, {
              deviceCategory: 'laptop',
              osPlatform: 'mac',
              passive: {
                isMac: true,
                isSafari: false,
                platform: 'macos',
                gpuRenderer: 'Apple GPU',
                gpuMasked: false,
                screenPhysical: '2560×1600 @2x',
                dpr: 2,
                cores: 8,
                coresCapped: false,
                userAgent: 'TestAgent',
              },
              payload: null,
              findings: [],
              onImport: () => {},
              onClearPayload: () => {},
            })
          )
        );
      });

      assert.equal(
        env.document.getByTestId('desktop-native-scanner'),
        null,
        'desktop-native-scanner must NOT render in web mode'
      );
    } finally {
      delete env.window.__TAURI_INTERNALS__;
      await React.act(async () => {
        root.unmount();
      });
      env.restore();
    }
  });

  test('Desktop mode with mocked __TAURI_INTERNALS__ localizes all 4 languages, USB states, empty USB, and errors', async () => {
    const { DeepImportPanel, I18nContext, getTranslations, DEMO_MACOS_PAYLOAD } = sharedBundle.mod;
    const passive = {
      isMac: true,
      isSafari: false,
      platform: 'macos',
      gpuRenderer: 'Apple GPU',
      gpuMasked: false,
      screenPhysical: '2560×1600 @2x',
      dpr: 2,
      cores: 8,
      coresCapped: false,
      userAgent: 'TestAgent',
    };

    for (const lang of ['vi', 'en', 'ja', 'ko']) {
      const env = createTestEnvironment();
      const container = env.document.createElement('div');
      env.document.body.appendChild(container);
      const root = ReactDOMClient.createRoot(container);
      const t = getTranslations(lang);
      const ds = t.detect.desktopScanner;

      let usbListMode = 'empty';
      let resolveLocalScan = null;
      let shouldThrowLocal = false;
      let localThrowValue = null;
      const importedPayloads = [];
      const scannedUsbCalls = [];

      env.window.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args) => {
          if (cmd === 'scan_local_machine') {
            if (shouldThrowLocal) {
              throw localThrowValue;
            }
            return new Promise((resolve) => {
              resolveLocalScan = resolve;
            });
          }
          if (cmd === 'list_usb_devices') {
            if (usbListMode === 'empty') return [];
            return [
              {
                id: 'ios-udid-1',
                platform: 'ios',
                transport: 'USB-C / Lightning',
                name: 'iPhone 15 Pro',
                state: 'ready',
                detail: 'iOS 18.1',
              },
              {
                id: 'android-ser-2',
                platform: 'android',
                transport: 'USB-C (ADB)',
                name: 'Pixel 8',
                state: 'unauthorized',
                detail: 'ADB: unauthorized',
              },
              {
                id: 'ios-udid-3',
                platform: 'ios',
                transport: 'USB-C / Lightning',
                name: 'iPad Air',
                state: 'locked',
                detail: 'Trust prompt required',
              },
            ];
          }
          if (cmd === 'scan_usb_device') {
            scannedUsbCalls.push(args);
            return DEMO_MACOS_PAYLOAD;
          }
          throw new Error(`Unexpected Tauri command: ${cmd}`);
        },
      };

      try {
        await React.act(async () => {
          root.render(
            React.createElement(
              I18nContext.Provider,
              { value: { lang, t, setLang: () => {} } },
              React.createElement(DeepImportPanel, {
                deviceCategory: 'laptop',
                osPlatform: 'mac',
                passive,
                payload: null,
                findings: [],
                onImport: (p) => importedPayloads.push(p),
                onClearPayload: () => {},
              })
            )
          );
        });

        const scanner = env.document.getByTestId('desktop-native-scanner');
        assert.ok(scanner, `desktop-native-scanner must render when __TAURI_INTERNALS__ exists (${lang})`);
        assert.ok(scanner.textContent.includes(ds.title), `${lang} missing scanner title`);
        assert.ok(scanner.textContent.includes(ds.description), `${lang} missing scanner description`);
        assert.equal(env.document.getByTestId('desktop-scan-local-btn').textContent.trim(), ds.scanDeviceBtn);
        assert.equal(env.document.getByTestId('desktop-list-usb-btn').textContent.trim(), ds.detectUsbBtn);

        if (lang !== 'en') {
          for (const literal of FORBIDDEN_EN_LITERALS_IN_NON_EN) {
            assert.equal(
              scanner.textContent.includes(literal),
              false,
              `Leftover English literal "${literal}" found in ${lang} desktop-native-scanner`
            );
          }
        }

        // 1. Busy state during scan_local_machine
        await React.act(async () => {
          env.click(env.document.getByTestId('desktop-scan-local-btn'));
        });
        assert.equal(env.document.getByTestId('desktop-scan-local-btn').textContent.trim(), ds.scanningBtn);
        if (lang !== 'en') {
          assert.equal(scanner.textContent.includes('Scanning...'), false);
        }
        await React.act(async () => {
          resolveLocalScan(DEMO_MACOS_PAYLOAD);
        });
        assert.equal(importedPayloads.length, 1);
        assert.equal(env.document.getByTestId('desktop-scan-local-btn').textContent.trim(), ds.scanDeviceBtn);

        // 2. Empty USB list -> desktop-usb-empty
        usbListMode = 'empty';
        await React.act(async () => {
          env.click(env.document.getByTestId('desktop-list-usb-btn'));
        });
        const emptyEl = env.document.getByTestId('desktop-usb-empty');
        assert.ok(emptyEl, `${lang} must render desktop-usb-empty when 0 USB devices detected`);
        assert.equal(emptyEl.textContent.trim(), ds.noUsbDetected);

        // 3. USB devices with ready, unauthorized, locked states
        usbListMode = 'populated';
        await React.act(async () => {
          env.click(env.document.getByTestId('desktop-list-usb-btn'));
        });
        assert.equal(env.document.getByTestId('desktop-usb-empty'), null);
        const allButtons = scanner.querySelectorAll('button');
        const usbReadyBtn = allButtons.find((b) => b.textContent.trim() === ds.scanUsbBtn);
        const usbUnauthBtn = allButtons.find((b) => b.textContent.trim() === ds.usbStateUnauthorized);
        const usbLockedBtn = allButtons.find((b) => b.textContent.trim() === ds.usbStateLocked);
        assert.ok(usbReadyBtn, `${lang} missing ready USB button (${ds.scanUsbBtn})`);
        assert.ok(usbUnauthBtn, `${lang} missing unauthorized USB button (${ds.usbStateUnauthorized})`);
        assert.ok(usbLockedBtn, `${lang} missing locked USB button (${ds.usbStateLocked})`);
        assert.equal(usbReadyBtn.disabled, false);
        assert.equal(usbUnauthBtn.disabled, true);
        assert.equal(usbLockedBtn.disabled, true);

        if (lang !== 'en') {
          for (const literal of FORBIDDEN_EN_LITERALS_IN_NON_EN) {
            assert.equal(
              scanner.textContent.includes(literal),
              false,
              `Leftover English literal "${literal}" found in ${lang} populated USB list`
            );
          }
        }

        // Click ready USB button invokes scan_usb_device
        await React.act(async () => {
          env.click(usbReadyBtn);
        });
        assert.deepEqual(scannedUsbCalls, [{ platform: 'ios', deviceId: 'ios-udid-1' }]);

        // 4. Error rendering with localized prefix + unknownError fallback
        shouldThrowLocal = true;
        localThrowValue = new Error('USB transport timeout');
        await React.act(async () => {
          env.click(env.document.getByTestId('desktop-scan-local-btn'));
        });
        const errEl = env.document.getByTestId('desktop-scanner-error');
        assert.ok(errEl, `${lang} must render desktop-scanner-error on failure`);
        assert.ok(
          errEl.textContent.includes(`${ds.errorPrefix}: USB transport timeout`),
          `${lang} desktop-scanner-error must include localized prefix: ${errEl.textContent}`
        );

        localThrowValue = '';
        await React.act(async () => {
          env.click(env.document.getByTestId('desktop-scan-local-btn'));
        });
        const fallbackErrEl = env.document.getByTestId('desktop-scanner-error');
        assert.ok(fallbackErrEl);
        assert.ok(
          fallbackErrEl.textContent.includes(`${ds.errorPrefix}: ${ds.unknownError}`),
          `${lang} desktop-scanner-error must fall back to unknownError: ${fallbackErrEl.textContent}`
        );
      } finally {
        delete env.window.__TAURI_INTERNALS__;
        await React.act(async () => {
          root.unmount();
        });
        env.restore();
      }
    }
  });
});
