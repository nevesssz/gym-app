// Registo do service worker (sw.js) e deteção de versões novas.
//
// Fluxo de uma atualização:
//   - o browser instala a versão nova em segundo plano e deixa-a "à espera";
//   - aqui deteta-se isso e avisa-se a app (onUpdateAvailable);
//   - quando o utilizador carrega em "Atualizar", applyUpdate() pede à versão
//     nova para ativar e a página recarrega já com os ficheiros novos.

const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

let waitingWorker = null;

/**
 * Regista o service worker.
 * `onUpdateAvailable()` é chamado quando há uma versão nova pronta a ativar.
 */
export async function registerServiceWorker({ onUpdateAvailable }) {
  if (!('serviceWorker' in navigator)) return;

  // No PC, durante o desenvolvimento, a cache faria aparecer sempre a versão
  // antiga dos ficheiros. Por isso, em localhost só se usa com "?sw" no endereço.
  if (isLocalhost && !new URLSearchParams(location.search).has('sw')) {
    // Desfaz um registo de testes anterior, incluindo as caches.
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) await registration.unregister();
    for (const name of await caches.keys()) {
      if (name.startsWith('gym-tracker-')) await caches.delete(name);
    }
    return;
  }

  let registration;
  try {
    registration = await navigator.serviceWorker.register('sw.js');
  } catch (error) {
    console.error('Service worker não registado:', error);
    return;
  }

  const notify = (worker) => {
    waitingWorker = worker;
    onUpdateAvailable();
  };

  // Já havia uma versão nova à espera (descarregada numa visita anterior).
  // Só conta como atualização se já houver uma versão a controlar a página;
  // na primeira instalação não há nada para atualizar.
  if (registration.waiting && navigator.serviceWorker.controller) {
    notify(registration.waiting);
  }

  // Uma versão nova começou a instalar-se: avisa quando estiver pronta.
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        notify(worker);
      }
    });
  });

  // O iOS não recarrega a página quando a app volta do fundo, por isso
  // procura-se uma versão nova sempre que a app volta a ficar visível.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      registration.update().catch(() => {}); // sem rede: tenta-se da próxima vez
    }
  });
}

/** Ativa a versão nova e recarrega a página com ela. */
export function applyUpdate() {
  if (!waitingWorker) return;
  // Quando a versão nova assumir o controlo, recarrega.
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
    once: true,
  });
  waitingWorker.postMessage('skip-waiting');
}

/** Versão da cache em uso (ex.: "v3"), ou null se não houver service worker. */
export function getAppVersion() {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) return Promise.resolve(null);

  return new Promise((resolve) => {
    // Canal privado para a resposta do service worker.
    const channel = new MessageChannel();
    channel.port1.onmessage = (event) => resolve(event.data);
    controller.postMessage('get-version', [channel.port2]);
    setTimeout(() => resolve(null), 1000); // sem resposta: desiste
  });
}
