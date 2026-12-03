// Pré-visualização de um treino, antes de o começar: os exercícios por
// ordem, com o alvo e o peso da última sessão.
//
// Os exercícios vêm sempre do plano (exercisesFor / optionalFor), para a
// futura edição do plano na app (v5) funcionar sem mudanças aqui.

import {
  TYPE_LABELS,
  exercisesFor,
  optionalFor,
  getAllWorkouts,
  findActiveWorkout,
  findLastOfType,
  createWorkout,
  discardWorkout,
} from './workouts.js';
import { findPrevious, shouldIncrease, bestSet, lastUsedVariant } from './progress.js';
import { hasVariants, variantName } from './library.js';
import { formatKg, formatRelativeDay, formatTime, escapeHtml } from './format.js';
import { ask } from './dialog.js';

const section = document.getElementById('preview');

/**
 * Desenha a pré-visualização de um tipo de treino ('upper' ou 'lower').
 * `onStart(workout)`: abre o ecrã de treino com o treino acabado de criar.
 * `onContinue(workout)`: abre o treino que já estava a meio.
 * `onBack()`: volta à página de escolha.
 */
export async function renderPreview(type, { onStart, onContinue, onBack }) {
  const workouts = await getAllWorkouts();
  // O "previous" vem só de treinos terminados.
  const completed = workouts.filter((w) => w.endedAt !== null);
  const exercises = exercisesFor(type);
  const last = findLastOfType(workouts, type);
  const optional = optionalFor(type);

  const countText = exercises.length === 1 ? '1 exercício' : `${exercises.length} exercícios`;
  const lastText = last ? `Última vez ${formatRelativeDay(last.startedAt)}` : 'Ainda não feito';

  // Em cada exercício, a variante que vai ficar escolhida no treino (a da
  // última sessão) e o previous dessa variante.
  const rows = exercises
    .map((exercise, i) => {
      const variant = lastUsedVariant(completed, exercise.id);
      return exerciseRowHtml(exercise, i + 1, variant, findPrevious(completed, exercise.id, variant));
    })
    .join('');
  const optionalRow = optional
    ? `<li class="preview-item">
         <span></span>
         <span class="preview-name">${escapeHtml(optional.name)}</span>
         <span class="caption">opcional</span>
       </li>`
    : '';

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="preview-back">‹ Voltar</button>
      <h1 class="title">${TYPE_LABELS[type]}</h1>
      <p class="caption">${countText} · ${lastText}</p>
    </header>
    <div class="card">
      <div class="preview-item preview-labels caption" aria-hidden="true">
        <span></span><span>Exercício e alvo</span><span>Última vez</span>
      </div>
      <ol class="preview-list">${rows}${optionalRow}</ol>
    </div>
    <nav class="bottom-bar">
      <button class="btn btn-primary" id="preview-start">Começar treino</button>
    </nav>
  `;

  section.querySelector('#preview-back').addEventListener('click', onBack);

  const startButton = section.querySelector('#preview-start');
  startButton.addEventListener('click', async () => {
    startButton.disabled = true; // evita criar dois treinos com um duplo toque

    // Só pode haver um treino a meio: avisa antes de começar outro.
    const active = findActiveWorkout(await getAllWorkouts());
    if (active) {
      const answer = await ask(
        `Tens um treino de ${TYPE_LABELS[active.type]} a meio`,
        [
          { label: 'Continuar esse treino', value: 'continue', primary: true },
          { label: 'Descartar e começar este', value: 'discard' },
          { label: 'Cancelar', value: '' },
        ],
        `Começou ${formatRelativeDay(active.startedAt)} às ${formatTime(active.startedAt)}. ` +
          'Se o descartares, as séries registadas nele são apagadas.',
      );
      if (answer === 'continue') {
        onContinue(active);
        return;
      }
      if (answer !== 'discard') {
        startButton.disabled = false;
        return;
      }
      await discardWorkout(active);
    }

    onStart(await createWorkout(type));
  });
}

function exerciseRowHtml(exercise, number, variant, previous) {
  // Peso da última sessão: o maior (a melhor série), ou "—" se nunca foi feito.
  const kg = previous ? `${formatKg(bestSet(previous.sets).kg)} kg` : '—';
  const increase = shouldIncrease(previous, exercise)
    ? '<span class="increase caption">↑ Sobe o peso</span>'
    : '';
  // Nome da variante só nos exercícios que têm várias.
  const variantText = hasVariants(exercise.id) ? ` · ${escapeHtml(variantName(exercise.id, variant))}` : '';

  return `
    <li class="preview-item">
      <span class="caption tabular">${number}</span>
      <span class="preview-name">${escapeHtml(exercise.name)}</span>
      <span class="preview-kg tabular">${kg}</span>
      <span></span>
      <span class="caption tabular">${exercise.sets} × ${exercise.repMin}–${exercise.repMax}${variantText}</span>
      ${increase}
    </li>`;
}
