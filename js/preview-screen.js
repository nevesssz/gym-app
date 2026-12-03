// Pré-visualização de um treino guardado, antes de o começar: os exercícios
// por ordem, com o alvo e o peso da última sessão.
//
// "Alterar lista" deixa reordenar, remover e adicionar exercícios. As
// alterações ficam numa cópia (draft); ao começar pergunta se são só desta
// vez ou se ficam guardadas no treino. "Editar treino" abre o editor
// (nome, séries e reps, abdominais, apagar).

import {
  getAllWorkouts,
  findActiveWorkout,
  findLastOfRoutine,
  createWorkout,
  discardWorkout,
  workoutName,
} from './workouts.js';
import { saveRoutine, snapshotOf } from './routines.js';
import { findPrevious, shouldIncrease, bestSet, lastUsedVariant } from './progress.js';
import { hasVariants, variantName, withTarget, exerciseName } from './library.js';
import { editableListHtml, applyListAction } from './exercise-list.js';
import { formatKg, formatRelativeDay, formatTime, escapeHtml } from './format.js';
import { ask, tell } from './dialog.js';

const section = document.getElementById('preview');

// Estado do ecrã: { routine, draft, editing, completed, last, callbacks }
let state = null;

/**
 * Desenha a pré-visualização de um treino guardado.
 * `onStart(workout)`: abre o ecrã de treino com o treino acabado de criar.
 * `onContinue(workout)`: abre o treino que já estava a meio.
 * `onBack()`: volta à página de escolha. `onEdit()`: abre o editor.
 * `pick(excludedIds)`: abre o seletor de exercícios; devolve os ids, ou null.
 */
export async function renderPreview(routine, { onStart, onContinue, onBack, onEdit, pick }) {
  const workouts = await getAllWorkouts();
  state = {
    routine,
    draft: structuredClone(routine.exercises), // a lista que vai ser feita
    editing: false,
    // O "previous" vem só de treinos terminados.
    completed: workouts.filter((w) => w.endedAt !== null),
    last: findLastOfRoutine(workouts, routine.id),
    onStart,
    onContinue,
    onEdit,
    pick,
  };

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="preview-back">‹ Voltar</button>
      <h1 class="title">${escapeHtml(routine.name)}</h1>
      <p class="caption" id="preview-summary"></p>
    </header>
    <div class="preview-tools">
      <button class="btn-ghost" id="preview-toggle"></button>
      <button class="btn-ghost" id="preview-edit">Editar treino</button>
    </div>
    <div class="preview-changed" id="preview-changed" hidden>
      <p class="caption">Lista alterada para este treino.</p>
      <button class="btn-ghost" id="preview-reset">Repor</button>
    </div>
    <div class="card" id="preview-body"></div>
    <nav class="bottom-bar">
      <button class="btn btn-primary" id="preview-start">Começar treino</button>
    </nav>
  `;

  section.querySelector('#preview-back').addEventListener('click', onBack);
  section.querySelector('#preview-edit').addEventListener('click', () => state.onEdit());
  section.querySelector('#preview-toggle').addEventListener('click', () => {
    state.editing = !state.editing;
    renderBody();
  });
  section.querySelector('#preview-reset').addEventListener('click', () => {
    state.draft = structuredClone(state.routine.exercises);
    renderBody();
  });
  section.querySelector('#preview-body').addEventListener('click', onBodyClick);
  section.querySelector('#preview-start').addEventListener('click', start);

  renderBody();
}

/** true se a lista for diferente da do treino guardado. */
function isChanged() {
  return JSON.stringify(state.draft) !== JSON.stringify(state.routine.exercises);
}

function renderBody() {
  const exercises = state.draft.map(withTarget);
  const n = exercises.length;
  const countText = n === 1 ? '1 exercício' : `${n} exercícios`;
  const lastText = state.last ? `Última vez ${formatRelativeDay(state.last.startedAt)}` : 'Ainda não feito';

  section.querySelector('#preview-summary').textContent = `${countText} · ${lastText}`;
  section.querySelector('#preview-toggle').textContent = state.editing ? 'Concluído' : 'Alterar lista';
  section.querySelector('#preview-changed').hidden = !isChanged();
  section.querySelector('#preview-start').disabled = n === 0;

  let body;
  if (state.editing) {
    body = `
      <ol class="routine-list">${editableListHtml(exercises)}</ol>
      <button class="btn" id="preview-add">+ Adicionar exercícios</button>`;
  } else if (n === 0) {
    body = '<p class="secondary">A lista está vazia. Toca em “Alterar lista” para juntar exercícios.</p>';
  } else {
    // Em cada exercício, a variante que vai ficar escolhida no treino (a da
    // última sessão) e o previous dessa variante.
    const rows = exercises
      .map((exercise, i) => {
        const variant = lastUsedVariant(state.completed, exercise.id);
        return exerciseRowHtml(exercise, i + 1, variant, findPrevious(state.completed, exercise.id, variant));
      })
      .join('');
    // Item opcional no fim (os abdominais).
    const optionalRow = state.routine.abs
      ? `<li class="preview-item">
           <span></span>
           <span class="preview-name">${escapeHtml(exerciseName('abs'))}</span>
           <span class="caption">opcional</span>
         </li>`
      : '';
    body = `
      <div class="preview-item preview-labels caption" aria-hidden="true">
        <span></span><span>Exercício e alvo</span><span>Última vez</span>
      </div>
      <ol class="preview-list">${rows}${optionalRow}</ol>`;
  }
  section.querySelector('#preview-body').innerHTML = body;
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

async function onBodyClick(event) {
  if (event.target.closest('#preview-add')) {
    const ids = await state.pick(state.draft.map((e) => e.id));
    if (ids?.length > 0) {
      state.draft.push(...ids.map((id) => ({ id })));
      renderBody();
      section.querySelector('#preview-add').scrollIntoView({ block: 'center' });
    }
    return;
  }

  const button = event.target.closest('button[data-action]');
  if (button && applyListAction(state.draft, button.dataset.action, Number(button.dataset.index))) {
    renderBody();
  }
}

// ---------- Começar ----------

async function start(event) {
  const button = event.currentTarget; // depois de um await, currentTarget já é null
  button.disabled = true; // evita criar dois treinos com um duplo toque

  // 1. Só pode haver um treino a meio: avisa antes de começar outro.
  //    Só se descarta no fim, depois de todas as perguntas (pode cancelar).
  const active = findActiveWorkout(await getAllWorkouts());
  if (active) {
    const answer = await ask(
      `Tens um treino de ${workoutName(active)} a meio`,
      [
        { label: 'Continuar esse treino', value: 'continue', primary: true },
        { label: 'Descartar e começar este', value: 'discard' },
        { label: 'Cancelar', value: '' },
      ],
      `Começou ${formatRelativeDay(active.startedAt)} às ${formatTime(active.startedAt)}. ` +
        'Se o descartares, as séries registadas nele são apagadas.',
    );
    if (answer === 'continue') {
      state.onContinue(active);
      return;
    }
    if (answer !== 'discard') {
      button.disabled = false;
      return;
    }
  }

  // 2. Lista alterada: só para este treino, ou fica guardada no treino?
  let keep = 'once';
  if (isChanged()) {
    keep = await ask(
      'Manter alterações?',
      [
        { label: 'Só desta vez', value: 'once', primary: true },
        { label: 'Guardar no treino', value: 'save' },
        { label: 'Cancelar', value: '' },
      ],
      `Alteraste a lista de exercícios do ${state.routine.name}.`,
    );
    if (!keep) {
      button.disabled = false;
      return;
    }
  }

  // 3. Grava e começa.
  try {
    if (active) await discardWorkout(active);
    if (keep === 'save') {
      state.routine = { ...state.routine, exercises: structuredClone(state.draft) };
      await saveRoutine(state.routine);
    }
    state.onStart(await createWorkout(snapshotOf(state.routine, state.draft)));
  } catch (error) {
    console.error(error);
    button.disabled = false;
    tell('Não foi possível começar o treino', error.message);
  }
}
