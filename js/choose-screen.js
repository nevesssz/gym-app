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
} from './workouts.js';
import { formatRelativeDay, escapeHtml } from './format.js';

const section = document.getElementById('choose');

/**
 * Desenha a página de escolha.
 * `onSelect(type)` abre a pré-visualização desse tipo de treino.
 * `onBack()` volta ao ecrã principal.
 */
export async function renderChoose({ onSelect, onBack }) {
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

  // Tocar num cartão só abre a pré-visualização; o treino começa lá.
  for (const button of section.querySelectorAll('.card-button')) {
    button.addEventListener('click', () => onSelect(button.dataset.type));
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
    <button class="card-button" data-type="${type}">
      <span class="choice-head">
        <span class="choice-name">${TYPE_LABELS[type]}</span>
        ${isSuggested ? '<span class="tag tag-accent">Sugerido</span>' : ''}
      </span>
      <span class="secondary">${exercisesText}</span>
      <span class="caption">${lastText}</span>
    </button>`;
}
