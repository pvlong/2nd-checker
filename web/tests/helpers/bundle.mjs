import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const WEB_ROOT = path.resolve(__dirname, '../..');
export const REPO_ROOT = path.resolve(WEB_ROOT, '..');

const require = createRequire(import.meta.url);
const esbuild = require(path.join(WEB_ROOT, 'node_modules/esbuild'));

const sharedReactPlugin = {
  name: 'external-shared-react',
  setup(build) {
    build.onResolve({ filter: /^(react|react-dom)(\/.*)?$/ }, (args) => {
      const resolved = require.resolve(args.path, {
        paths: [path.join(WEB_ROOT, 'node_modules')],
      });
      return { path: resolved, external: true };
    });
  },
};

function buildCommonOptions(outfile, options = {}) {
  const baseUrl = options.baseUrl ?? '/';
  return {
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    jsx: 'automatic',
    plugins: [sharedReactPlugin],
    define: {
      'import.meta.env.BASE_URL': JSON.stringify(baseUrl),
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.MODE': '"test"',
    },
    resolveExtensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
    nodePaths: [path.join(WEB_ROOT, 'node_modules')],
  };
}

/**
 * Bundles a TypeScript/TSX entry from web/src into a CJS file inside a temp dir
 * using Vite's bundled esbuild, sharing the exact installed React 19 instance.
 */
export async function bundleWebEntry(entryRelPath, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), '2ndcheck-test-bundle-'));
  const outfile = path.join(tmpDir, 'bundle.cjs');

  await esbuild.build({
    ...buildCommonOptions(outfile, options),
    entryPoints: [path.join(WEB_ROOT, entryRelPath)],
  });

  const mod = require(outfile);
  return {
    mod,
    cleanup() {
      delete require.cache[outfile];
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

/**
 * Bundles a virtual TypeScript entry resolved relative to web/ so multiple
 * imports share exact React Contexts (e.g., I18nContext).
 */
export async function bundleWebVirtual(contents, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), '2ndcheck-test-bundle-'));
  const outfile = path.join(tmpDir, 'bundle.cjs');

  await esbuild.build({
    ...buildCommonOptions(outfile, options),
    stdin: {
      contents,
      resolveDir: WEB_ROOT,
      loader: 'ts',
      sourcefile: 'virtual-test-entry.ts',
    },
  });

  const mod = require(outfile);
  return {
    mod,
    cleanup() {
      delete require.cache[outfile];
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}
