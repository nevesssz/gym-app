// Página de escolha: os treinos guardados e "Novo treino".
//
// Os treinos vêm sempre de routines.js (IndexedDB). Tocar num cartão abre a
// pré-visualização; é lá que o treino começa (e que se edita ou apaga).

import { getAllWorkouts, findLastOfRoutine } from './workouts.js';
import { getRoutines } from './routines.js';
import { exerciseName } from './library.js';
import { formatRelativeDay, escapeHtml } from './format.js';

const section = document.getElementById('choose');

/**
 * Desenha a página de escolha.
 * `onSelect(routineId)` abre a pré-visualização desse treino.
 * `onNew()` abre o editor para criar um treino.
 * `onBack()` volta ao ecrã principal.
 */
export async function renderChoose({ onSelect, onNew, onBack }) {
  const workouts = await getAllWorkouts();
  const routines = getRoutines();
  const now = new Date();

  const cards =
    routines.length > 0
      ? routines.map((r) => choiceHtml(r, findLastOfRoutine(workouts, r.id), now)).join('')
      : '<div class="card"><p class="secondary">Ainda não tens treinos guardados. Cria o primeiro.</p></div>';

  // Sem treinos, "Novo treino" é a ação principal do ecrã.
  const newClass = routines.length > 0 ? 'btn' : 'btn btn-primary';

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="choose-back">‹ Voltar</button>
      <h1 class="title">Que treino?</h1>
    </header>
    <div class="choices">${cards}</div>
    <button class="${newClass}" id="choose-new">+ Novo treino</button>
  `;

  section.querySelector('#choose-back').addEventListener('click', onBack);
  section.querySelector('#choose-new').addEventListener('click', onNew);

  // Tocar num cartão só abre a pré-visualização; o treino começa lá.
  for (const button of section.querySelectorAll('.card-button')) {
    button.addEventListener('click', () => onSelect(button.dataset.routine));
  }
}

function choiceHtml(routine, last, now) {
  const count = routine.exercises.length;
  let exercisesText = count === 1 ? '1 exercício' : `${count} exercícios`;
  // Item opcional no fim (os abdominais).
  if (routine.abs) exercisesText += ` + ${exerciseName('abs').toLowerCase()}`;

  const lastText = last ? `Última vez ${formatRelativeDay(last.startedAt, now)}` : 'Ainda não feito';

  return `
    <button class="card-button" data-routine="${escapeHtml(routine.id)}">
      <span class="choice-name">${escapeHtml(routine.name)}</span>
      <span class="secondary">${escapeHtml(exercisesText)}</span>
      <span class="caption">${lastText}</span>
    </button>`;
}
