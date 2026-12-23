import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Version applicative : celle du package racine, source unique de vérité. */
const appVersion = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version as string;

/**
 * Commit court. Le déploiement VM construit dans un dépôt git, donc `git`
 * répond ; l'image Docker exclut `.git` (voir .dockerignore) et retombe sur
 * APP_COMMIT, sinon sur une chaîne vide — le pied de page s'en accommode.
 */
function commitCourt(): string {
  if (process.env.APP_COMMIT) return process.env.APP_COMMIT.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: fileURLToPath(new URL('.', import.meta.url)),
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

/**
 * Les adresses absolues de la page d'accueil, quand `VITE_SITE_ORIGIN` est
 * fournie : les aperçus de lien n'acceptent pas de chemin relatif, et l'adresse
 * officielle évite qu'un moteur de recherche retienne l'ancienne.
 */
function adressesAbsolues(): Plugin {
  let site = '';
  return {
    name: 'petanque-adresses-absolues',
    // `client/.env.production` n'est pas dans `process.env` : c'est Vite qui le lit.
    configResolved(config) {
      site = String(config.env.VITE_SITE_ORIGIN ?? '').replace(/\/+$/, '');
    },
    transformIndexHtml(html, ctx) {
      if (!site || !ctx.filename.endsWith('index.html')) return html;
      return html
        .replace(/(<meta property="og:image" content=")(\/[^"]*")/, `$1${site}$2`)
        .replace(
          '<meta property="og:type"',
          `<link rel="canonical" href="${site}/" />\n    <meta property="og:url" content="${site}/" />\n    <meta property="og:type"`,
        );
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
    __APP_COMMIT__: JSON.stringify(commitCourt()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // `main.tsx` appelle `registerSW` lui-même : rien à injecter.
      injectRegister: null,
      includeAssets: ['favicon.svg'],
      manifest: {
        id: '/',
        name: 'Treizéro — concours de pétanque',
        short_name: 'Treizéro',
        description:
          'Gestion de concours de pétanque : poules, tableaux, consolante — fonctionne sans connexion.',
        lang: 'fr',
        dir: 'ltr',
        theme_color: '#1d3d9c',
        background_color: '#f1f4fa',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        scope: '/',
        start_url: '/',
        categories: ['sports', 'productivity', 'utilities'],
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          {
            name: 'Nouveau concours',
            short_name: 'Nouveau',
            description: 'Créer un concours (assistant guidé)',
            url: '/?nouveau=1',
            icons: [{ src: '/maskable-192.png', sizes: '192x192' }]
          },
          {
            name: 'Palmarès du club',
            short_name: 'Palmarès',
            description: 'Vainqueurs et classement des clubs',
            url: '/palmares',
            icons: [{ src: '/maskable-192.png', sizes: '192x192' }]
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Page de passage ouverte par l'ancienne adresse, toujours en ligne.
        globIgnores: ['**/reprise.html'],
        importScripts: ['push-sw.js'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/reprise\.html$/],
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: 'NetworkOnly'
          }
        ]
      }
    }),
    adressesAbsolues()
  ],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url))
    }
  },
  build: {
    rollupOptions: {
      // L'application, et la page qui reçoit les données de l'ancienne adresse.
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        reprise: fileURLToPath(new URL('reprise.html', import.meta.url))
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787'
    }
  }
});
