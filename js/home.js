// Ecrã principal: começar um treino novo ou continuar o que ficou a meio.

import {
  TYPE_LABELS,
  getAllWorkouts,
  findActiveWorkout,
  findLastCompleted,
  suggestType,
  createWorkout,
  discardWorkout,
  durationMs,
  importWorkouts,
} from './workouts.js';
import { formatDate, formatTime, formatMinutes } from './format.js';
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
    <h1 class="app-title">Gym Tracker</h1>
    ${active ? activeCardHtml(active) : startCardHtml(suggestType(workouts))}
    ${last ? lastWorkoutHtml(last) : ''}
    ${backupHtml()}
  `;

  setupBackup(() => renderHome({ onOpenWorkout }));

  if (active) {
    section.querySelector('#continue').addEventListener('click', () => onOpenWorkout(active));
    section.querySelector('#discard').addEventListener('click', async () => {
      const answer = await ask(
        'Descartar o treino em curso?',
        [
          { label: 'Descartar', value: 'discard', danger: true },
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
    setupStartCard(onOpenWorkout);
  }
}

function typeTag(type) {
  return `<span class="type-tag ${type}">${TYPE_LABELS[type]}</span>`;
}

function startCardHtml(suggested) {
  // Um botão por tipo; o sugerido já vem escolhido.
  const option = (type) => `
    <button class="type-option" data-type="${type}" aria-pressed="${type === suggested}">
      ${TYPE_LABELS[type]}
      ${type === suggested ? '<small>sugerido</small>' : ''}
    </button>`;

  return `
    <div class="card">
      <h2 class="card-title">Novo treino</h2>
      <div class="type-picker" role="group" aria-label="Tipo de treino">
        ${option('upper')}
        ${option('lower')}
      </div>
      <button class="btn btn-primary btn-big" id="start">Começar treino</button>
    </div>`;
}

function setupStartCard(onOpenWorkout) {
  const options = section.querySelectorAll('.type-option');
  for (const option of options) {
    option.addEventListener('click', () => {
      for (const o of options) o.setAttribute('aria-pressed', String(o === option));
    });
  }

  const startButton = section.querySelector('#start');
  startButton.addEventListener('click', async () => {
    startButton.disabled = true; // evita criar dois treinos com um duplo toque
    const selected = section.querySelector('.type-option[aria-pressed="true"]');
    const workout = await createWorkout(selected.dataset.type);
    onOpenWorkout(workout);
  });
}

function activeCardHtml(workout) {
  return `
    <div class="card">
      <h2 class="card-title">Treino por terminar</h2>
      <p>
        ${typeTag(workout.type)}
        começou ${formatDate(workout.startedAt)} às ${formatTime(workout.startedAt)}
        <span class="muted">(há ${formatMinutes(durationMs(workout))})</span>
      </p>
      <button class="btn btn-primary btn-big" id="continue">Continuar treino</button>
      <button class="btn btn-danger" id="discard">Descartar treino</button>
    </div>`;
}

function lastWorkoutHtml(workout) {
  return `
    <p class="muted">
      Último treino: ${typeTag(workout.type)}
      ${formatDate(workout.startedAt)} · ${formatMinutes(durationMs(workout))}
    </p>`;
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
