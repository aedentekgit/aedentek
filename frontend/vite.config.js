import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';

const BUILD_TIME = Date.now();
const BUILD_VERSION = BUILD_TIME.toString(36);
const BUILD_DATE = new Date(BUILD_TIME).toISOString();

export default defineConfig({
  root: '.',
  base: '/',
  server: {
    port: 1234,
    host: true,
    // Disable automatic HMR/WebSocket full-reloads by default so background file
    // touches, test runs, or WebSocket reconnects never unexpectedly refresh the page.
    // Opt in with VITE_HMR=true when actively editing frontend files.
    hmr: process.env.VITE_HMR === 'true',
    watch: {
      ignored: [
        '**/test-reports/**',
        '**/test/**',
        '**/dist/**',
        '**/*.png',
        '**/*.jpg',
        '**/*.jpeg',
        '**/*.gif',
        '**/*.svg',
        '**/*.ico',
        '**/*.json',
        '**/*.md',
        '**/*.log',
        '**/.git/**',
        '**/.DS_Store',
      ],
    },
    proxy: {
      '/api': {
        target: process.env.VITE_API_TARGET || 'http://localhost:5001',
        changeOrigin: true,
      },
      '/uploads': {
        target: process.env.VITE_API_TARGET || 'http://localhost:5001',
        changeOrigin: true,
      },
      '/version.json': {
        target: process.env.VITE_API_TARGET || 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    {
      name: 'tessly-live-reload',
      // Never let the browser cache dev assets. Only trigger debounced live reloads
      // when explicitly opted in via VITE_HMR=true, and strictly for app source files.
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          res.setHeader('Pragma', 'no-cache');
          res.setHeader('Expires', '0');
          next();
        });
        if (process.env.VITE_HMR !== 'true') return;

        const assetsDir = path.resolve('assets') + path.sep;
        const indexHtml = path.resolve('index.html');
        let reloadTimer = null;
        const reload = (file) => {
          const resolved = path.resolve(file);
          const isAppFile =
            resolved === indexHtml ||
            (resolved.startsWith(assetsDir) && /\.(css|js|mjs)$/.test(resolved));
          if (!isAppFile) return;
          clearTimeout(reloadTimer);
          reloadTimer = setTimeout(() => {
            server.ws.send({ type: 'full-reload', path: path.relative(process.cwd(), resolved) });
          }, 150);
        };
        server.watcher.on('change', reload);
      },
    },
    {
      name: 'tessly-routes-handler',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          // Allow /tessly/assets/... to point directly to /assets/...
          if (req.url && req.url.startsWith('/tessly/assets/')) {
            req.url = req.url.replace('/tessly/assets/', '/assets/');
          } else if (req.url && (req.url === '/tessly' || req.url === '/tessly/' || req.url.startsWith('/tessly/#'))) {
            req.url = '/index.html';
          }
          next();
        });
      },
    },
    {
      name: 'aedentek-version-plugin',
      transformIndexHtml(html) {
        if (html.includes('name="app-build"')) return html;
        return html.replace(
          '</head>',
          `  <meta name="app-build" content="${BUILD_VERSION}" />\n  <meta name="app-build-time" content="${BUILD_TIME}" />\n</head>`
        );
      },
      closeBundle() {
        const distDir = path.resolve('dist');
        if (fs.existsSync(distDir)) {
          fs.writeFileSync(
            path.join(distDir, 'version.json'),
            JSON.stringify({ version: BUILD_VERSION, buildTime: BUILD_TIME, buildDate: BUILD_DATE }, null, 2)
          );
        }
      },
    },
  ],
});
