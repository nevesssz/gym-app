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
} from './workouts.js';
import { formatDate, formatTime, formatMinutes } from './format.js';
import { ask } from './dialog.js';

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
  `;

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
