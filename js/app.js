// Arranque da app, separadores e mudança entre ecrãs.

import { openDB } from './db.js';
import { loadPlan } from './workouts.js';
import { renderHome } from './home.js';
import { openWorkout } from './workout-screen.js';
import { renderData } from './data-screen.js';

const statusEl = document.getElementById('status');
const tabbar = document.getElementById('tabbar');
const screens = {
  home: document.getElementById('home'),
  workout: document.getElementById('workout'),
  stats: document.getElementById('stats'),
  data: document.getElementById('data'),
};

/**
 * Mostra um ecrã e esconde os outros.
 * A barra de separadores aparece em todos menos no ecrã de treino, que já
 * tem a sua própria navegação em baixo (Anterior / Saltar / Próximo).
 */
function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) {
    el.hidden = key !== name;
  }

  const withTabbar = name !== 'workout';
  tabbar.hidden = !withTabbar;
  // Dá espaço em baixo para o conteúdo não ficar tapado pela barra.
  document.body.classList.toggle('with-tabbar', withTabbar);

  for (const tab of tabbar.querySelectorAll('.tab')) {
    if (tab.dataset.tab === name) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  window.scrollTo(0, 0);
}

async function goHome() {
  await renderHome({ onOpenWorkout: goWorkout });
  showScreen('home');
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
}

start();
