import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  build: { target: 'es2020' },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-192.png', 'icon-512.png'],
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,png,json}'],
        maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
        navigateFallback: 'index.html',
        globIgnores: ['**/wn/**', '**/mesh/**'],
        runtimeCaching: [{ urlPattern: /\/(wn|mesh)\/[^/]+\.json$/, handler: 'CacheFirst', options: { cacheName: 'dict-shards', expiration: { maxEntries: 60 } } }],
      },
      manifest: {
        name: '論文で英語',
        short_name: '論文で英語',
        description: '論文・ニュース・映画の英語を読みながら語彙を増やし、文法・会話・発音も練習する英語学習アプリ',
        lang: 'ja',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f6f4ef',
        theme_color: '#0f3d3e',
        share_target: { action: './', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
});
