// The public website (pnpm website:dev, website:build, website:preview): static pages, no scripts, and the
// demo frame, which runs the extension's popup and background with stand-ins for the browser and the server.
// Separate from the extension build (WXT, wxt.config.ts) and from the root vite.config.ts (Vite+).

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { HEADERS_FILE, renderDemoFrame, renderPage } from './site.ts';

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const root = fromHere('.').replace(/\/$/, '');

/** The extension's licence, its notices and the licence of the Roboto fonts the site also uses (once if they are the same) */
const license = () =>
  [...new Set(['../LICENSE', '../NOTICE.md', '../public/fonts/LICENSE.txt'].map((path) => readFileSync(fromHere(path), 'utf8')))].join(
    '\n\n',
  );

export default defineConfig(({ command }) => ({
  root,
  base: '/',
  // Several pages, no single-page fallback: an unknown address gets 404.html, as on the host
  appType: 'mpa',
  publicDir: fromHere('./public'),
  plugins: [
    {
      name: 'ntfy-desk-website',
      transformIndexHtml: {
        // Before Vite resolves the pages' images and styles, so the shared parts go through it too
        order: 'pre',
        handler: (html, context) => {
          const page = basename(context.filename, '.html');
          return page === 'demo-frame' ? renderDemoFrame(root, command === 'build') : renderPage(html, page, root, command === 'build');
        },
      },
      configureServer(server) {
        server.middlewares.use('/LICENSE.txt', (_request, response) => {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8');
          response.end(license());
        });
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'LICENSE.txt', source: license() });
        this.emitFile({ type: 'asset', fileName: '_headers', source: HEADERS_FILE });
        // Fixed, unhashed name: the pages' og:image points at this absolute URL
        this.emitFile({ type: 'asset', fileName: 'social-card.png', source: readFileSync(fromHere('./media/social-card.png')) });
      },
    },
  ],
  resolve: {
    alias: [
      // The demo frame's stand-ins for the extension APIs, and the extension's own path alias
      { find: 'wxt/browser', replacement: fromHere('./demo/browser.ts') },
      { find: '@', replacement: fromHere('..').replace(/\/$/, '') },
      // The extension's stylesheet asks for its fonts at the root of the extension (its public folder)
      { find: /^\/fonts\//, replacement: fromHere('../public/fonts/') },
    ],
  },
  define: {
    // What WXT sets for a Chromium build; the demo shows the Chromium version of the popup
    'import.meta.env.BROWSER': JSON.stringify('chrome'),
    'import.meta.env.EXTENSION_VERSION': JSON.stringify(
      (JSON.parse(readFileSync(fromHere('../package.json'), 'utf8')) as { version: string }).version,
    ),
  },
  server: { host: '127.0.0.1', port: 5180, strictPort: true, open: false },
  preview: { host: '127.0.0.1', port: 5181, strictPort: true, open: false },
  build: {
    // Every image and font is a file of the site: the Content-Security-Policy allows no data: URLs
    assetsInlineLimit: 0,
    modulePreload: false,
    outDir: fromHere('../.output/website'),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: fromHere('./index.html'),
        'setup-instructions': fromHere('./setup-instructions.html'),
        'privacy-policy': fromHere('./privacy-policy.html'),
        '404': fromHere('./404.html'),
        demo: fromHere('./demo.html'),
        'demo-frame': fromHere('./demo-frame.html'),
      },
    },
  },
}));
