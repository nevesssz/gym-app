// Arranque da app, separadores e mudança entre ecrãs.

import { openDB } from './db.js';
import { loadPlan } from './workouts.js';
import { renderHome } from './home.js';
import { renderChoose } from './choose-screen.js';
import { openWorkout } from './workout-screen.js';
import { renderData } from './data-screen.js';
import { registerServiceWorker, applyUpdate } from './pwa.js';

const statusEl = document.getElementById('status');
const updateBanner = document.getElementById('update-banner');
const tabbar = document.getElementById('tabbar');
const screens = {
  home: document.getElementById('home'),
  choose: document.getElementById('choose'),
  workout: document.getElementById('workout'),
  stats: document.getElementById('stats'),
  data: document.getElementById('data'),
};

// Ecrãs que não são um separador: qual separador fica ativo neles.
const parentTab = { choose: 'home' };

/**
 * Mostra um ecrã e esconde os outros.
 * A barra de separadores aparece em todos menos no ecrã de treino, que já
 * tem a sua própria navegação em baixo (Anterior / Saltar / Próximo).
 */
function showScreen(name) {
  currentScreen = name;
  for (const [key, el] of Object.entries(screens)) {
    el.hidden = key !== name;
  }
  refreshUpdateBanner();

  const withTabbar = name !== 'workout';
  tabbar.hidden = !withTabbar;
  // Dá espaço em baixo para o conteúdo não ficar tapado pela barra.
  document.body.classList.toggle('with-tabbar', withTabbar);

  const activeTab = parentTab[name] ?? name;
  for (const tab of tabbar.querySelectorAll('.tab')) {
    if (tab.dataset.tab === activeTab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  window.scrollTo(0, 0);
}

// ---------- Versão nova da app ----------

let currentScreen = null;
let updateAvailable = false;

/** O aviso aparece em todos os ecrãs menos no de treino. */
function refreshUpdateBanner() {
  updateBanner.hidden = !(updateAvailable && currentScreen !== 'workout');
}

document.getElementById('update-button').addEventListener('click', (event) => {
  event.currentTarget.disabled = true;
  applyUpdate(); // a página recarrega com a versão nova
});

// ---------- Navegação ----------

async function goHome() {
  await renderHome({ onStart: goChoose, onOpenWorkout: goWorkout });
  showScreen('home');
}

/** Página de escolha (Upper / Lower), aberta pelo botão "Começar treino". */
async function goChoose() {
  await renderChoose({ onStart: goWorkout, onBack: goHome });
  showScreen('choose');
}

async function goWorkout(workout) {
  await openWorkout(workout, { onExit: goHome });
  showScreen('workout');
}

async function goData() {
  await renderData();
  showScreen('data');
}

const tabActions = {
  home: goHome,
  stats: () => showScreen('stats'),
  data: goData,
};

tabbar.addEventListener('click', (event) => {
  const tab = event.target.closest('.tab');
  if (tab) tabActions[tab.dataset.tab]();
});

async function start() {
  try {
    await Promise.all([loadPlan(), openDB()]);
  } catch (error) {
    console.error(error);
    statusEl.textContent = `Não foi possível arrancar a app: ${error.message}`;
    return;
  }
  statusEl.textContent = '';

  // Pede ao browser para não apagar os dados quando faltar espaço no disco.
  // (Pode recusar; não faz mal.)
  navigator.storage?.persist?.();

  await goHome();

  // Cache offline e deteção de versões novas (ver js/pwa.js e sw.js).
  registerServiceWorker({
    onUpdateAvailable: () => {
      updateAvailable = true;
      refreshUpdateBanner();
    },
  });
}

start();
