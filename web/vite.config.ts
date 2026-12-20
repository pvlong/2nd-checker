import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createDownloadsMiddleware(dirPath: string, base: string) {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const prefix = `${normalizedBase}downloads/`;
  const resolvedRoot = path.resolve(dirPath);

  return (
    req: { method?: string; url?: string },
    res: {
      statusCode: number;
      setHeader(name: string, value: string): void;
      end(chunk?: string | Buffer): void;
    },
    next: () => void
  ) => {
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      next();
      return;
    }

    let pathname: string;
    try {
      const safeUrl = (req.url ?? '/').replace(/^\/+/, '/');
      pathname = new URL(safeUrl, 'http://localhost').pathname;
    } catch {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    const matchedPrefix = pathname.startsWith(prefix)
      ? prefix
      : pathname.startsWith('/downloads/')
        ? '/downloads/'
        : null;

    if (!matchedPrefix) {
      next();
      return;
    }

    const rawSegment = pathname.slice(matchedPrefix.length);
    let fileName: string;
    try {
      fileName = decodeURIComponent(rawSegment);
    } catch {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    // Reject empty segment or any path separator / traversal before resolving on disk
    if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    const targetPath = path.resolve(resolvedRoot, fileName);
    if (path.dirname(targetPath) !== resolvedRoot) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(targetPath);
    } catch {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    if (!stat.isFile()) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end(method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Length', String(stat.size));

    if (method === 'HEAD') {
      res.end();
      return;
    }

    res.end(fs.readFileSync(targetPath));
  };
}

function downloadsDeliveryPlugin(): Plugin {
  return {
    name: '2ndcheck-downloads-delivery',
    configureServer(server) {
      const dir = path.resolve(__dirname, 'public/downloads');
      server.middlewares.use(createDownloadsMiddleware(dir, server.config.base));
    },
    configurePreviewServer(server) {
      const dir = path.resolve(__dirname, 'dist/downloads');
      server.middlewares.use(createDownloadsMiddleware(dir, server.config.base));
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), downloadsDeliveryPlugin()],
});
