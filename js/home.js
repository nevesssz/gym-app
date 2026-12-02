// Ecrã principal: começar um treino novo ou continuar o que ficou a meio.

import {
  TYPE_LABELS,
  WEEKLY_GOAL,
  getAllWorkouts,
  findActiveWorkout,
  findLastCompleted,
  suggestType,
  countThisWeek,
  createWorkout,
  discardWorkout,
  durationMs,
  importWorkouts,
} from './workouts.js';
import { formatDate, formatLongDate, formatTime, formatMinutes } from './format.js';
import { ask, tell } from './dialog.js';
import { exportWorkouts, readBackupFile } from './backup.js';

const section = document.getElementById('home');

/**
 * Desenha o ecrã principal.
 * `onOpenWorkout(workout)` é chamado para abrir o ecrã de treino.
 */
export async function renderHome({ onOpenWorkout }) {
  const workouts = await getAllWorkouts();
  const active = findActiveWorkout(workouts);
  const last = findLastCompleted(workouts);

  section.innerHTML = `
    <header class="screen-head">
      <p class="caption">${formatLongDate(new Date())}</p>
      <h1 class="title">Treino</h1>
    </header>
    ${active ? activeHtml(active) : startHtml(suggestType(workouts), last)}
    <div class="cards-2">
      ${lastWorkoutCardHtml(last)}
      ${weekCardHtml(countThisWeek(workouts))}
    </div>
    ${backupHtml()}
  `;

  setupBackup(() => renderHome({ onOpenWorkout }));

  if (active) {
    section.querySelector('#continue').addEventListener('click', () => onOpenWorkout(active));
    section.querySelector('#discard').addEventListener('click', async () => {
      const answer = await ask(
        'Descartar o treino em curso?',
        [
          { label: 'Descartar', value: 'discard' },
          { label: 'Cancelar', value: '' },
        ],
        'As séries registadas neste treino são apagadas.',
      );
      if (answer === 'discard') {
        await discardWorkout(active);
        await renderHome({ onOpenWorkout });
      }
    });
  } else {
    setupStart(onOpenWorkout);
  }
}

// ---------- Começar treino ----------

function startHtml(suggested, last) {
  // Controlo segmentado: um botão por tipo; o sugerido já vem escolhido.
  const segment = (type) => `
    <button class="segment" data-type="${type}" aria-pressed="${type === suggested}">
      ${TYPE_LABELS[type]}
    </button>`;

  const hint = last
    ? `Sugerido: ${TYPE_LABELS[suggested]} (o último foi ${TYPE_LABELS[last.type]})`
    : `Sugerido: ${TYPE_LABELS[suggested]}`;

  return `
    <div class="start">
      <div class="segmented" role="group" aria-label="Tipo de treino">
        ${segment('upper')}
        ${segment('lower')}
      </div>
      <p class="caption">${hint}</p>
      <button class="btn btn-primary" id="start">Começar treino</button>
    </div>`;
}

function setupStart(onOpenWorkout) {
  const segments = section.querySelectorAll('.segment');
  for (const segment of segments) {
    segment.addEventListener('click', () => {
      for (const s of segments) s.setAttribute('aria-pressed', String(s === segment));
    });
  }

  const startButton = section.querySelector('#start');
  startButton.addEventListener('click', async () => {
    startButton.disabled = true; // evita criar dois treinos com um duplo toque
    const selected = section.querySelector('.segment[aria-pressed="true"]');
    const workout = await createWorkout(selected.dataset.type);
    onOpenWorkout(workout);
  });
}

// ---------- Treino por terminar ----------

function activeHtml(workout) {
  return `
    <div class="card">
      <p class="caption">Treino por terminar</p>
      <p>
        <span class="tag">${TYPE_LABELS[workout.type]}</span>
        começou ${formatDate(workout.startedAt)} às
        <span class="tabular">${formatTime(workout.startedAt)}</span>
      </p>
      <p class="caption tabular">Há ${formatMinutes(durationMs(workout))}</p>
      <button class="btn btn-primary" id="continue">Continuar treino</button>
      <button class="btn" id="discard">Descartar treino</button>
    </div>`;
}

// ---------- Cartões ----------

function lastWorkoutCardHtml(last) {
  if (!last) {
    return `
      <div class="card">
        <p class="caption">Último treino</p>
        <p class="secondary">Ainda nenhum</p>
      </div>`;
  }
  return `
    <div class="card">
      <p class="caption">Último treino</p>
      <p class="stat-value">${TYPE_LABELS[last.type]}</p>
      <p class="caption tabular">${formatDate(last.startedAt)}<br>${formatMinutes(durationMs(last))}</p>
    </div>`;
}

function weekCardHtml(count) {
  // Um segmento por treino do objetivo; os feitos ficam na cor de destaque.
  let segments = '';
  for (let i = 0; i < WEEKLY_GOAL; i++) {
    segments += `<span class="${i < count ? 'done' : ''}"></span>`;
  }
  return `
    <div class="card">
      <p class="caption">Esta semana</p>
      <p class="stat-value tabular" aria-label="${count} de ${WEEKLY_GOAL} treinos">
        ${count}<small>/${WEEKLY_GOAL}</small>
      </p>
      <div class="week-bar" aria-hidden="true">${segments}</div>
    </div>`;
}

// ---------- Cópia de segurança ----------

const plural = (n) => (n === 1 ? '1 treino' : `${n} treinos`);

function backupHtml() {
  return `
    <div class="backup">
      <h2 class="section-title">Cópia de segurança</h2>
      <div class="row-2">
        <button class="btn" id="export">Exportar</button>
        <button class="btn" id="import">Importar</button>
      </div>
      <input type="file" id="import-file" accept=".json,application/json" hidden>
    </div>`;
}

function setupBackup(rerender) {
  section.querySelector('#export').addEventListener('click', async () => {
    try {
      const count = await exportWorkouts();
      if (count === 0) tell('Ainda não há treinos.', 'O ficheiro foi criado, mas está vazio.');
    } catch (error) {
      console.error(error);
      tell('Não foi possível exportar', error.message);
    }
  });

  // O botão "Importar" abre o seletor de ficheiros (o <input> está escondido).
  const fileInput = section.querySelector('#import-file');
  section.querySelector('#import').addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // permite escolher o mesmo ficheiro outra vez
    if (!file) return;

    let workouts;
    try {
      workouts = await readBackupFile(file);
    } catch (error) {
      tell('Ficheiro inválido', error.message);
      return;
    }
    if (workouts.length === 0) {
      tell('O ficheiro não tem treinos.');
      return;
    }

    const answer = await ask(
      `Importar ${plural(workouts.length)}?`,
      [
        { label: 'Importar', value: 'import', primary: true },
        { label: 'Cancelar', value: '' },
      ],
      'Os treinos com a mesma data de início são substituídos pelos do ficheiro. Os outros ficam como estão.',
    );
    if (answer !== 'import') return;

    try {
      await importWorkouts(workouts);
    } catch (error) {
      console.error(error);
      tell('Não foi possível importar', error.message);
      return;
    }
    await tell(`${plural(workouts.length)} importado${workouts.length === 1 ? '' : 's'}.`);
    rerender();
  });
}
