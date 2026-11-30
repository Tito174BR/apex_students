import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Tailwind só é usado dentro da área autenticada (ver src/assets/tailwind.css,
  // importado unicamente por AppLayout.vue) — as páginas públicas continuam no
  // CSS próprio do projeto. O plugin só processa o arquivo que tem
  // `@import "tailwindcss"`, então não afeta o resto do app.
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
    tailwindcss(),
    VitePWA({
      // O usuário decide quando atualizar: evita trocar a versão no meio de uma sessão de estudo.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Apex Student',
        short_name: 'Apex Student',
        description:
          'Tutor de estudos com IA que aprende com você, planos adaptativos e acompanhamento de progresso.',
        lang: 'pt-BR',
        dir: 'ltr',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone', 'minimal-ui'],
        orientation: 'any',
        background_color: '#0b1222',
        theme_color: '#0b1222',
        categories: ['education', 'productivity'],
        launch_handler: { client_mode: 'focus-existing' },
        icons: [
          { src: '/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/monochrome-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'monochrome',
          },
        ],
        // Ativam o diálogo de instalação rico do Chrome (Android: narrow; desktop: wide).
        screenshots: [
          {
            src: '/screenshots/home-narrow.jpg',
            sizes: '412x915',
            type: 'image/jpeg',
            form_factor: 'narrow',
            label: 'Página inicial do Apex Student no celular',
          },
          {
            src: '/screenshots/home-wide.jpg',
            sizes: '1280x800',
            type: 'image/jpeg',
            form_factor: 'wide',
            label: 'Página inicial do Apex Student no computador',
          },
        ],
        shortcuts: [
          {
            name: 'Estudar agora',
            short_name: 'Estudar',
            url: '/dashboard?source=pwa-shortcut',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Radar do Futuro',
            short_name: 'Radar',
            url: '/radar-do-futuro?source=pwa-shortcut',
            icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        // App shell completo (inclui chunks lazy das rotas) disponível offline.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Splash do iOS e screenshots só são lidos na instalação, e a logo dos e-mails nem é
        // da página: não pesam no precache.
        // Pesos do modelo do nsfwjs (~3,5 MB): só baixam quando a moderação de imagem roda.
        globIgnores: ['splash/**', 'screenshots/**', 'email/**', 'assets/group1-shard*'],
        navigateFallback: '/index.html',
        // A API nunca cai no fallback de SPA nem vai para cache: dados de estudante são
        // por sessão (cookie HttpOnly) e não podem vazar em computador compartilhado.
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
