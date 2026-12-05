// Service worker: guarda a app em cache para funcionar offline.
//
// Como funciona a atualização:
//  1. O browser compara este ficheiro, byte a byte, com o que tem instalado.
//  2. Se for diferente, instala esta versão em segundo plano: descarrega
//     todos os ficheiros de APP_FILES para uma cache nova (CACHE_NAME).
//  3. A versão nova fica "à espera" até a página pedir para a ativar
//     (botão "Atualizar") ou até a app ser fechada e reaberta.
//  4. Ao ativar, apaga as caches das versões anteriores.
//
// REGRA: sempre que se publica uma alteração a qualquer ficheiro da app
// (incluindo plan.json e exercises.json), sobe-se CACHE_VERSION. É essa
// mudança neste ficheiro que faz o browser instalar a versão nova.

const CACHE_VERSION = 'v17';
// O prefixo ficou com o nome antigo da app ("Gym Tracker"): mudá-lo deixaria
// a cache v1 por apagar no iPhone.
const CACHE_PREFIX = 'gym-tracker-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// Ficheiros da app, relativos à pasta deste ficheiro (/gym-app/ no GitHub
// Pages). Um ficheiro novo da app tem de ser acrescentado aqui.
const APP_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'plan.json',
  'exercises.json',
  'css/styles.css',
  'js/app.js',
  'js/backup.js',
  'js/choose-screen.js',
  'js/db.js',
  'js/dialog.js',
  'js/exercise-list.js',
  'js/exercise-picker.js',
  'js/format.js',
  'js/history-detail.js',
  'js/history-screen.js',
  'js/home.js',
  'js/library.js',
  'js/preview-screen.js',
  'js/profile.js',
  'js/profile-screen.js',
  'js/progress.js',
  'js/pwa.js',
  'js/routine-editor.js',
  'js/routines.js',
  'js/stats-screen.js',
  'js/summary-screen.js',
  'js/toast.js',
  'js/workout-screen.js',
  'js/workouts.js',
  // Chart.js (gráficos das Estatísticas), guardado em lib/ para funcionar offline.
  'lib/chart.umd.min.js',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  // As imagens de arranque (splash/) ficam de fora: são 11 e cada iPhone
  // só usa uma.
];

// Instalação: guarda todos os ficheiros na cache desta versão.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // cache: 'reload' ignora a cache HTTP do browser (o GitHub Pages manda
      // guardar ficheiros 10 minutos) e vai sempre buscar a versão publicada.
      // Se algum ficheiro falhar, a instalação falha e fica a versão antiga.
      cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' }))),
    ),
  );
  // Sem skipWaiting() aqui: a versão nova espera até a página pedir.
});

// Ativação: apaga as caches de versões anteriores e passa a controlar a página.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

// Mensagens da página (ver js/pwa.js).
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') {
    self.skipWaiting(); // o utilizador carregou em "Atualizar"
  } else if (event.data === 'get-version') {
    event.ports[0]?.postMessage(CACHE_VERSION);
  }
});

// Pedidos: responde primeiro com a cache (rápido e funciona sem rede).
self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Só pedidos GET a ficheiros deste site.
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);

      // Abrir a app (navegação): devolve sempre o index.html guardado.
      if (request.mode === 'navigate') {
        const page = await cache.match('index.html');
        if (page) return page;
      }

      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;

      // Não está na cache (ex.: ficheiro esquecido em APP_FILES): vai à rede
      // e guarda uma cópia para a próxima vez.
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    })(),
  );
});
