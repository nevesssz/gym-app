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

// ---------- Transições entre ecrãs ----------
// 'forward': entrar num sub-ecrã (a página nova vem da direita);
// 'back': voltar (vem da esquerda); 'fade': entre separadores;
// 'none': sem animação (ex.: redesenhar o mesmo ecrã).
// Com a View Transitions API, o browser tira uma "fotografia" do ecrã antigo
// e anima-a para o novo (o CSS está em styles.css, "Transições"). Sem ela,
// só o ecrã novo entra, com uma animação CSS. Com "reduzir movimento" no
// sistema, nada anima.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

// A transição em curso: só essa pode limpar o data-motion do <html> no fim
// (uma transição nova cancela a anterior, que ainda acaba depois).
let currentTransition = null;

/**
 * Mostra um ecrã com uma transição (ver acima). Devolve uma promessa que
 * resolve quando o ecrã já mudou: com a API, a mudança só acontece no frame
 * seguinte, por isso quem precisa do ecrã novo (ex.: o "Desfazer") espera.
 */
function showScreen(name, motion = 'none') {
  const update = () => switchScreen(name);
  if (motion === 'none' || name === currentScreen || reduceMotion.matches) {
    update();
    return Promise.resolve();
  }

  if (document.startViewTransition) {
    const root = document.documentElement;
    root.dataset.motion = motion; // escolhe a animação no CSS
    const transition = document.startViewTransition(update);
    currentTransition = transition;
    transition.ready.catch(() => {}); // cancelada por outra: não é um erro
    transition.finished
      .catch(() => {})
      .finally(() => {
        if (currentTransition === transition) delete root.dataset.motion;
      });
    return transition.updateCallbackDone;
  }

  update();
  animateIn(screens[name], motion);
  return Promise.resolve();
}

/** Sem a View Transitions API: só o ecrã novo anima (classes enter-* no CSS). */
function animateIn(el, motion) {
  el.classList.remove('enter-forward', 'enter-back', 'enter-fade');
  void el.offsetWidth; // obriga o browser a recomeçar a animação
  el.classList.add(`enter-${motion}`);
  el.addEventListener('animationend', () => el.classList.remove(`enter-${motion}`), { once: true });
}

/** Mostra um ecrã e esconde os outros (sem animação). */
function switchScreen(name) {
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
// Começar um treino: Início → Escolha → Pré-visualização → Treino → Resumo.
// Cada go…(motion) desenha o ecrã e mostra-o com a transição `motion`
// (ver "Transições entre ecrãs"). Os callbacks passados aos ecrãs são
// sempre funções novas, () => go…(…): um listener de clique passava o
// evento como primeiro argumento.

async function goHome(motion = 'none') {
  await renderHome({ onStart: () => goChoose('forward'), onOpenWorkout: goWorkout });
  await showScreen('home', motion);
}

/** Página de escolha (os treinos guardados), aberta pelo botão "Começar treino". */
async function goChoose(motion = 'none') {
  await renderChoose({
    onSelect: (routineId) => goPreview(routineId, 'forward'),
    onNew: () => goEditor(null, 'choose'),
    onBack: () => goHome('back'),
  });
  await showScreen('choose', motion);
}

/** Pré-visualização de um treino guardado, antes de o começar. */
async function goPreview(routineId, motion = 'none') {
  await renderPreview(findRoutine(routineId), {
    onStart: goWorkout,
    onContinue: goWorkout,
    onBack: () => goChoose('back'),
    onEdit: () => goEditor(routineId, 'preview'),
    pick: (excluded) => pickExercises(excluded, 'preview'),
  });
  await showScreen('preview', motion);
}

/**
 * Editor de treinos: `routineId` null cria um novo. `from` é o ecrã de onde
 * se veio ('choose' ou 'preview'): "Cancelar" volta lá tal como estava;
 * depois de gravar, volta lá redesenhado.
 */
async function goEditor(routineId, from) {
  renderEditor(routineId ? findRoutine(routineId) : null, {
    onSaved: (routine) => (from === 'preview' ? goPreview(routine.id, 'back') : goChoose('back')),
    onCancel: () => showScreen(from, 'back'),
    onDeleted: routineDeleted,
    pick: (excluded) => pickExercises(excluded, 'editor'),
  });
  await showScreen('editor', 'forward');
}

/**
 * Seletor de exercícios, aberto pelo editor ou pela pré-visualização.
 * Devolve os ids escolhidos (ou null) e regressa a `returnTo` sem o
 * redesenhar: o que lá estava (nome escrito, lista alterada) fica.
 */
function pickExercises(excluded, returnTo) {
  return new Promise((resolve) => {
    const finish = async (ids) => {
      await showScreen(returnTo, 'back');
      resolve(ids);
    };
    renderPicker({ excluded, onDone: finish, onCancel: () => finish(null) });
    showScreen('picker', 'forward');
  });
}

/** Depois de apagar um treino guardado: volta à escolha e mostra "Desfazer". */
async function routineDeleted(deleted) {
  toastScreen = 'choose';
  await goChoose('back');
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
  await openWorkout(workout, {
    onExit: (finished) => (finished ? goSummary(finished) : goHome('back')),
  });
  await showScreen('workout', 'forward');
}

/** Resumo de um treino que acabou de terminar; "Concluir" volta ao início. */
async function goSummary(workout) {
  await renderSummary(workout.id, { onDone: () => goHome('back') });
  await showScreen('summary', 'forward');
}

/**
 * Estatísticas. `keepMonth`: true ao voltar do detalhe de um treino (fica no
 * mesmo mês); ao tocar no separador abre no mês atual.
 */
async function goStats({ keepMonth = false, motion = 'none' } = {}) {
  await renderStats({ keepMonth, onOpenWorkout: (id) => goDetail(id, 'stats') });
  await showScreen('stats', motion);
}

async function goHistory(motion = 'none') {
  await renderHistory({ onOpen: (id) => goDetail(id, 'history'), onOpenProfile: goProfile });
  await showScreen('history', motion);
}

/** Perfil, aberto no topo do Histórico. */
async function goProfile() {
  await openProfile({ onBack: () => goHistory('back') });
  await showScreen('profile', 'forward');
}

// De onde se pode abrir o detalhe de um treino, e como se volta para lá.
const detailOrigins = {
  history: { label: '‹ Histórico', back: (motion) => goHistory(motion) },
  stats: { label: '‹ Estatísticas', back: (motion) => goStats({ keepMonth: true, motion }) },
};

/** Detalhe de um treino, aberto a partir de `from` ('history' ou 'stats'). */
async function goDetail(id, from) {
  parentTab.detail = from; // o separador de onde se veio fica ativo
  await openWorkoutDetail(id, {
    backLabel: detailOrigins[from].label,
    onBack: () => detailOrigins[from].back('back'),
    onDeleted: (workout) => workoutDeleted(workout, from),
  });
  await showScreen('detail', 'forward');
}

/**
 * Depois de apagar um treino: volta ao ecrã de onde se veio e mostra
 * "Desfazer" durante uns segundos. Desfazer grava outra vez o mesmo registo
 * (mesmo id), por isso o treino volta tal e qual.
 */
async function workoutDeleted(workout, from) {
  toastScreen = from;
  await detailOrigins[from].back('back');
  showToast('Treino apagado', {
    actionLabel: 'Desfazer',
    onAction: async () => {
      await saveWorkout(workout);
      if (currentScreen === from) await detailOrigins[from].back('none');
    },
  });
}

// Entre separadores: fade.
const tabActions = {
  home: () => goHome('fade'),
  stats: () => goStats({ motion: 'fade' }),
  history: () => goHistory('fade'),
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
