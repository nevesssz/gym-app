// Página de escolha: Upper ou Lower, antes de começar um treino.
//
// Os exercícios de cada tipo vêm sempre do plano (exercisesFor / getPlan),
// nunca escritos aqui, para a futura edição do plano na app (v5) funcionar
// sem mudanças nesta página.

import {
  TYPE_LABELS,
  getPlan,
  exercisesFor,
  getAllWorkouts,
  findLastCompleted,
  findLastOfType,
  suggestType,
  createWorkout,
} from './workouts.js';
import { formatRelativeDay, escapeHtml } from './format.js';

const section = document.getElementById('choose');

/**
 * Desenha a página de escolha.
 * `onStart(workout)` abre o ecrã de treino com o treino acabado de criar.
 * `onBack()` volta ao ecrã principal.
 */
export async function renderChoose({ onStart, onBack }) {
  const workouts = await getAllWorkouts();
  // "Sugerido" = o tipo oposto ao do último treino; sem treinos, nenhum.
  const suggested = findLastCompleted(workouts) ? suggestType(workouts) : null;
  const now = new Date();

  const cards = Object.keys(TYPE_LABELS)
    .map((type) => choiceHtml(type, findLastOfType(workouts, type), type === suggested, now))
    .join('');

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="choose-back">‹ Voltar</button>
      <h1 class="title">Que treino?</h1>
    </header>
    <div class="choices">${cards}</div>
  `;

  section.querySelector('#choose-back').addEventListener('click', onBack);

  const buttons = section.querySelectorAll('.choice');
  for (const button of buttons) {
    button.addEventListener('click', async () => {
      // Evita criar dois treinos com um duplo toque.
      for (const b of buttons) b.disabled = true;
      const workout = await createWorkout(button.dataset.type);
      onStart(workout);
    });
  }
}

function choiceHtml(type, last, isSuggested, now) {
  const count = exercisesFor(type).length;
  let exercisesText = count === 1 ? '1 exercício' : `${count} exercícios`;

  // Item opcional no fim do lower (os abdominais), também do plano.
  const optional = type === 'lower' ? getPlan().lowerOptional : null;
  if (optional) exercisesText += ` + ${escapeHtml(optional.name.toLowerCase())}`;

  const lastText = last ? `Última vez ${formatRelativeDay(last.startedAt, now)}` : 'Ainda não feito';

  return `
    <button class="choice" data-type="${type}">
      <span class="choice-head">
        <span class="choice-name">${TYPE_LABELS[type]}</span>
        ${isSuggested ? '<span class="tag tag-accent">Sugerido</span>' : ''}
      </span>
      <span class="secondary">${exercisesText}</span>
      <span class="caption">${lastText}</span>
    </button>`;
}
