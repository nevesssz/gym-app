// Arranque da app, separadores e mudança entre ecrãs.

import { openDB } from './db.js';
import { saveWorkout } from './workouts.js';
import { loadLibrary } from './library.js';
import { loadRoutines, findRoutine, restoreRoutine } from './routines.js';
import { renderHome } from './home.js';
import { renderChoose } from './choose-screen.js';
import { renderPreview } from './preview-screen.js';
import { renderEditor } from './routine-editor.js';
import { renderPicker } from './exercise-picker.js';
import { openWorkout } from './workout-screen.js';
import { renderSummary } from './summary-screen.js';
import { renderStats } from './stats-screen.js';
import { renderHistory } from './history-screen.js';
import { openWorkoutDetail } from './history-detail.js';
import { openProfile } from './profile-screen.js';
import { showToast, hideToast } from './toast.js';
import { registerServiceWorker, applyUpdate } from './pwa.js';

const statusEl = document.getElementById('status');
const updateBanner = document.getElementById('update-banner');
const tabbar = document.getElementById('tabbar');
const screens = {
  home: document.getElementById('home'),
  choose: document.getElementById('choose'),
  preview: document.getElementById('preview'),
  editor: document.getElementById('editor'),
  picker: document.getElementById('picker'),
  workout: document.getElementById('workout'),
  summary: document.getElementById('summary'),
  stats: document.getElementById('stats'),
  history: document.getElementById('history'),
  detail: document.getElementById('detail'),
  profile: document.getElementById('profile'),
};

// Ecrãs que não são um separador: qual separador fica ativo neles.
// O do detalhe muda conforme se abriu no Histórico ou nas Estatísticas (goDetail).
const parentTab = { choose: 'home', preview: 'home', detail: 'history', profile: 'history' };

// Ecrã onde está o aviso "Treino apagado · Desfazer" (o toast sai ao mudar de ecrã).
let toastScreen = null;

// Ecrãs com a sua própria barra em baixo, onde a barra de separadores sai:
// o treino (Anterior / Saltar / Próximo), o resumo no fim (Concluir), a
// pré-visualização (Começar treino), o editor de treinos e o seletor de
// exercícios (Cancelar / ...).
const withoutTabbar = ['workout', 'summary', 'preview', 'editor', 'picker'];

/** Mostra um ecrã e esconde os outros. */
function showScreen(name) {
  currentScreen = name;
  for (const [key, el] of Object.entries(screens)) {
    el.hidden = key !== name;
  }
  refreshUpdateBanner();
  // O "Treino apagado · Desfazer" só fica no ecrã para onde se voltou.
  if (name !== toastScreen) hideToast();

  const withTabbar = !withoutTabbar.includes(name);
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
// Começar um treino: Início → Escolha → Pré-visualização → Treino.

async function goHome() {
  await renderHome({ onStart: goChoose, onOpenWorkout: goWorkout });
  showScreen('home');
}

/** Página de escolha (os treinos guardados), aberta pelo botão "Começar treino". */
async function goChoose() {
  await renderChoose({ onSelect: goPreview, onNew: () => goEditor(null, 'choose'), onBack: goHome });
  showScreen('choose');
}

/** Pré-visualização de um treino guardado, antes de o começar. */
async function goPreview(routineId) {
  await renderPreview(findRoutine(routineId), {
    onStart: goWorkout,
    onContinue: goWorkout,
    onBack: goChoose,
    onEdit: () => goEditor(routineId, 'preview'),
    pick: (excluded) => pickExercises(excluded, 'preview'),
  });
  showScreen('preview');
}

/**
 * Editor de treinos: `routineId` null cria um novo. `from` é o ecrã de onde
 * se veio ('choose' ou 'preview'): "Cancelar" volta lá tal como estava;
 * depois de gravar, volta lá redesenhado.
 */
function goEditor(routineId, from) {
  renderEditor(routineId ? findRoutine(routineId) : null, {
    onSaved: (routine) => (from === 'preview' ? goPreview(routine.id) : goChoose()),
    onCancel: () => showScreen(from),
    onDeleted: routineDeleted,
    pick: (excluded) => pickExercises(excluded, 'editor'),
  });
  showScreen('editor');
}

/**
 * Seletor de exercícios, aberto pelo editor ou pela pré-visualização.
 * Devolve os ids escolhidos (ou null) e regressa a `returnTo` sem o
 * redesenhar: o que lá estava (nome escrito, lista alterada) fica.
 */
function pickExercises(excluded, returnTo) {
  return new Promise((resolve) => {
    const finish = (ids) => {
      showScreen(returnTo);
      resolve(ids);
    };
    renderPicker({ excluded, onDone: finish, onCancel: () => finish(null) });
    showScreen('picker');
  });
}

/** Depois de apagar um treino guardado: volta à escolha e mostra "Desfazer". */
async function routineDeleted(deleted) {
  toastScreen = 'choose';
  await goChoose();
  showToast('Treino apagado', {
    actionLabel: 'Desfazer',
    onAction: async () => {
      await restoreRoutine(deleted);
      if (currentScreen === 'choose') await goChoose();
    },
  });
}

async function goWorkout(workout) {
  // Ao terminar o treino abre o resumo; com "‹ Sair" volta ao início.
  await openWorkout(workout, { onExit: (finished) => (finished ? goSummary(finished) : goHome()) });
  showScreen('workout');
}

/** Resumo de um treino que acabou de terminar; "Concluir" volta ao início. */
async function goSummary(workout) {
  await renderSummary(workout.id, { onDone: goHome });
  showScreen('summary');
}

/**
 * Estatísticas. `keepMonth`: true ao voltar do detalhe de um treino (fica no
 * mesmo mês); ao tocar no separador abre no mês atual.
 */
async function goStats({ keepMonth = false } = {}) {
  await renderStats({ keepMonth, onOpenWorkout: (id) => goDetail(id, 'stats') });
  showScreen('stats');
}

async function goHistory() {
  await renderHistory({ onOpen: (id) => goDetail(id, 'history'), onOpenProfile: goProfile });
  showScreen('history');
}

/** Perfil, aberto no topo do Histórico. */
async function goProfile() {
  await openProfile({ onBack: goHistory });
  showScreen('profile');
}

// De onde se pode abrir o detalhe de um treino, e como se volta para lá.
const detailOrigins = {
  history: { label: '‹ Histórico', back: goHistory },
  stats: { label: '‹ Estatísticas', back: () => goStats({ keepMonth: true }) },
};

/** Detalhe de um treino, aberto a partir de `from` ('history' ou 'stats'). */
async function goDetail(id, from) {
  parentTab.detail = from; // o separador de onde se veio fica ativo
  await openWorkoutDetail(id, {
    backLabel: detailOrigins[from].label,
    onBack: detailOrigins[from].back,
    onDeleted: (workout) => workoutDeleted(workout, from),
  });
  showScreen('detail');
}

/**
 * Depois de apagar um treino: volta ao ecrã de onde se veio e mostra
 * "Desfazer" durante uns segundos. Desfazer grava outra vez o mesmo registo
 * (mesmo id), por isso o treino volta tal e qual.
 */
async function workoutDeleted(workout, from) {
  toastScreen = from;
  await detailOrigins[from].back();
  showToast('Treino apagado', {
    actionLabel: 'Desfazer',
    onAction: async () => {
      await saveWorkout(workout);
      if (currentScreen === from) await detailOrigins[from].back();
    },
  });
}

const tabActions = {
  home: goHome,
  stats: () => goStats(),
  history: goHistory,
};

tabbar.addEventListener('click', (event) => {
  const tab = event.target.closest('.tab');
  if (tab) tabActions[tab.dataset.tab]();
});

async function start() {
  try {
    // A biblioteca de exercícios vem do IndexedDB (e do exercises.json).
    // Os treinos guardados vêm depois: na primeira vez são criados a partir
    // do plan.json, que refere os exercícios da biblioteca pelo id.
    await openDB();
    await loadLibrary();
    await loadRoutines();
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
