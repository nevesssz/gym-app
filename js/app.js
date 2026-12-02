// Arranque da app e mudança entre ecrãs.

import { openDB } from './db.js';
import { loadPlan } from './workouts.js';
import { renderHome } from './home.js';
import { openWorkout } from './workout-screen.js';

const statusEl = document.getElementById('status');
const screens = {
  home: document.getElementById('home'),
  workout: document.getElementById('workout'),
};

/** Mostra um ecrã e esconde os outros. */
function showScreen(name) {
  for (const [key, el] of Object.entries(screens)) {
    el.hidden = key !== name;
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
