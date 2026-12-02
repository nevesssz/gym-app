// Ecrã de treino: cronómetro, exercício atual, séries e navegação.
//
// Regras (combinadas antes de implementar):
//  - Cada alteração (− / + ou escrita manual) grava logo o exercício.
//  - "Próximo" grava os valores que estão à vista (mesmo pré-preenchidos).
//  - "Saltar" avança sem gravar os valores pré-preenchidos.
//  - Uma série só conta se tiver peso e pelo menos 1 rep.

import {
  TYPE_LABELS,
  getPlan,
  exercisesFor,
  getAllWorkouts,
  findPrevious,
  shouldIncrease,
  initialRows,
  setExerciseSets,
  saveWorkout,
  finishWorkout,
  getActiveIndex,
  setActiveIndex,
} from './workouts.js';
import {
  formatDuration,
  formatDate,
  formatKg,
  parseNumber,
  roundKg,
  escapeHtml,
} from './format.js';
import { ask, tell } from './dialog.js';

const section = document.getElementById('workout');

// Estado do ecrã enquanto está aberto.
let state = null;
// {
//   workout,    registo do treino em curso (é este objeto que se grava)
//   history,    os outros treinos (para o "previous"), sem o atual
//   exercises,  lista de exercícios do plano para este tipo de treino
//   index,      exercício atual
//   rows,       valores à vista: [{ kg, reps }, ...] (null = vazio)
//   timerId,
//   onExit,     função para voltar ao ecrã principal
// }

/** Abre o ecrã de treino para `workout`. */
export async function openWorkout(workout, { onExit }) {
  const all = await getAllWorkouts();
  const exercises = exercisesFor(workout.type);
  const savedIndex = await getActiveIndex(workout.id);

  state = {
    workout,
    history: all.filter((w) => w.id !== workout.id),
    exercises,
    index: Math.min(savedIndex, exercises.length - 1),
    rows: [],
    timerId: null,
    onExit,
  };

  section.innerHTML = `
    <header class="wk-header">
      <button class="btn-ghost" id="wk-home">‹ Sair</button>
      <span class="tag tabular" id="wk-progress"></span>
      <span class="timer tabular" id="wk-timer" aria-label="Duração do treino">00:00</span>
    </header>
    <div class="wk-body" id="wk-body"></div>
    <nav class="wk-nav">
      <button class="btn" id="wk-prev">Anterior</button>
      <button class="btn" id="wk-skip">Saltar</button>
      <button class="btn btn-primary" id="wk-next">Próximo</button>
    </nav>
  `;

  section.querySelector('#wk-home').addEventListener('click', leave);
  section.querySelector('#wk-prev').addEventListener('click', () => goTo(state.index - 1));
  section.querySelector('#wk-skip').addEventListener('click', skip);
  section.querySelector('#wk-next').addEventListener('click', next);

  // Os botões e campos das séries são recriados a cada exercício, por isso
  // os eventos são apanhados no contentor (delegação de eventos).
  const body = section.querySelector('#wk-body');
  body.addEventListener('click', onStepClick);
  body.addEventListener('change', onInputChange);
  body.addEventListener('focusin', onInputFocus);
  body.addEventListener('keydown', onInputKeydown);

  startTimer();
  renderExercise();
}

// ---------- Cronómetro ----------
// Calculado sempre a partir de startedAt: se o iPhone suspender a app com o
// ecrã bloqueado, ao voltar mostra logo o tempo certo.

function startTimer() {
  updateTimer();
  state.timerId = setInterval(updateTimer, 1000);
}

function updateTimer() {
  if (!state) return;
  const elapsed = Date.now() - new Date(state.workout.startedAt).getTime();
  section.querySelector('#wk-timer').textContent = formatDuration(elapsed);
}

// Ao voltar à app, atualiza logo (sem esperar pelo próximo tique).
document.addEventListener('visibilitychange', updateTimer);

function leave() {
  clearInterval(state.timerId);
  const { onExit } = state;
  state = null;
  onExit();
}

// ---------- Desenhar o exercício atual ----------

function currentExercise() {
  return state.exercises[state.index];
}

function renderExercise() {
  const exercise = currentExercise();
  const previous = findPrevious(state.history, exercise.id);
  const recorded = state.workout.exercises.find((e) => e.id === exercise.id);
  state.rows = initialRows(exercise, recorded, previous);

  const body = section.querySelector('#wk-body');
  const increase = shouldIncrease(previous, exercise)
    ? ' · <span class="increase">↑ Sobe o peso</span>'
    : '';

  body.innerHTML = `
    <div class="ex-head">
      <h2 class="title">${escapeHtml(exercise.name)}</h2>
      <p class="target tabular">${exercise.sets} × ${exercise.repMin}–${exercise.repMax}${increase}</p>
    </div>
    ${previousHtml(previous)}
    <div class="sets">
      <div class="set-fields sets-head caption">
        <span>Peso (kg)</span>
        <span>Reps</span>
      </div>
      ${state.rows.map((_, i) => setRowHtml(i)).join('')}
    </div>
  `;
  refreshInputs();

  // Etiqueta "Upper · 3/8" no topo
  section.querySelector('#wk-progress').textContent =
    `${TYPE_LABELS[state.workout.type]} · ${state.index + 1}/${state.exercises.length}`;

  // Botões de navegação
  section.querySelector('#wk-prev').disabled = state.index === 0;
  section.querySelector('#wk-next').textContent = isLast() ? 'Terminar treino' : 'Próximo';
  window.scrollTo(0, 0);
}

function previousHtml(previous) {
  if (!previous) {
    return `<div class="card previous"><p class="caption">Primeira vez neste exercício</p></div>`;
  }
  const sets = previous.sets.map((s) => `${formatKg(s.kg)} kg × ${s.reps}`).join(' · ');
  return `
    <div class="card previous">
      <p class="caption">Última vez · ${formatDate(previous.date)}</p>
      <p class="previous-sets tabular">${sets}</p>
    </div>`;
}

function setRowHtml(i) {
  const n = i + 1;
  return `
    <div class="set-row">
      <span class="set-label caption">Série ${n}</span>
      <div class="set-fields">
        <div class="stepper">
          <button class="step" data-set="${i}" data-field="kg" data-delta="-1" aria-label="Menos peso, série ${n}">−</button>
          <input class="num" data-set="${i}" data-field="kg" inputmode="decimal"
                 autocomplete="off" enterkeyhint="done" placeholder="kg" aria-label="Peso, série ${n}">
          <button class="step" data-set="${i}" data-field="kg" data-delta="1" aria-label="Mais peso, série ${n}">+</button>
        </div>
        <div class="stepper">
          <button class="step" data-set="${i}" data-field="reps" data-delta="-1" aria-label="Menos reps, série ${n}">−</button>
          <input class="num" data-set="${i}" data-field="reps" inputmode="numeric"
                 autocomplete="off" enterkeyhint="done" placeholder="reps" aria-label="Reps, série ${n}">
          <button class="step" data-set="${i}" data-field="reps" data-delta="1" aria-label="Mais reps, série ${n}">+</button>
        </div>
      </div>
    </div>`;
}

/** Copia os valores de state.rows para os campos do ecrã. */
function refreshInputs() {
  for (const input of section.querySelectorAll('.num')) {
    const value = state.rows[input.dataset.set][input.dataset.field];
    input.value = input.dataset.field === 'kg' ? formatKg(value) : value ?? '';
  }
}

// ---------- Alterar valores ----------

function onStepClick(event) {
  const button = event.target.closest('.step');
  if (!button) return;

  const i = Number(button.dataset.set);
  const field = button.dataset.field;
  const delta = Number(button.dataset.delta);
  const current = state.rows[i][field];

  if (field === 'reps') {
    if (current === null) {
      // Vazio: o "+" começa em repMin; o "−" não faz nada.
      if (delta > 0) setValue(i, 'reps', currentExercise().repMin);
    } else {
      setValue(i, 'reps', Math.max(0, current + delta));
    }
  } else {
    if (current === null) {
      // Sem peso não há de onde partir: abre o teclado para o escrever.
      section.querySelector(`.num[data-set="${i}"][data-field="kg"]`).focus();
    } else {
      setValue(i, 'kg', Math.max(0, roundKg(current + delta * currentExercise().step)));
    }
  }
}

function onInputChange(event) {
  const input = event.target;
  if (!input.classList.contains('num')) return;

  const i = Number(input.dataset.set);
  const field = input.dataset.field;
  const text = input.value.trim();
  let value = parseNumber(text);

  if (text !== '' && value === null) {
    refreshInputs(); // texto inválido: repõe o valor anterior
    return;
  }
  if (value !== null) value = field === 'reps' ? Math.round(value) : roundKg(value);
  setValue(i, field, value);
}

function onInputFocus(event) {
  // Seleciona o número todo para se poder escrever logo por cima.
  if (event.target.classList.contains('num')) event.target.select();
}

function onInputKeydown(event) {
  // "Enter" / "OK" no teclado fecha o teclado (e dispara o change).
  if (event.key === 'Enter' && event.target.classList.contains('num')) {
    event.target.blur();
  }
}

function setValue(i, field, value) {
  state.rows[i][field] = value;

  // Ao escrever o peso de uma série, as séries seguintes ainda sem peso
  // ficam com o mesmo (útil na primeira vez de um exercício).
  if (field === 'kg' && value !== null) {
    for (let j = i + 1; j < state.rows.length; j++) {
      if (state.rows[j].kg === null) state.rows[j].kg = value;
    }
  }

  refreshInputs();
  saveCurrent();
}

/** Grava o exercício atual com os valores à vista. */
function saveCurrent() {
  setExerciseSets(state.workout, currentExercise().id, state.rows);
  saveWorkout(state.workout).catch(showSaveError);
}

function showSaveError(error) {
  console.error(error);
  tell('Não foi possível gravar', error.message);
}

// ---------- Navegação ----------

function isLast() {
  return state.index === state.exercises.length - 1;
}

function goTo(index) {
  if (index < 0 || index >= state.exercises.length) return;
  state.index = index;
  // Desenha primeiro (síncrono) e só depois grava a posição, para que um
  // segundo toque rápido já encontre o ecrã e o estado certos.
  renderExercise();
  setActiveIndex(state.workout.id, index).catch(showSaveError);
}

function next() {
  saveCurrent();
  if (isLast()) finish();
  else goTo(state.index + 1);
}

function skip() {
  if (isLast()) finish();
  else goTo(state.index + 1);
}

async function finish() {
  let abs = null;

  if (state.workout.type === 'lower') {
    // Os abdominais (item opcional do lower) vêm do plan.json.
    const answer = await ask(`${getPlan().lowerOptional.name}?`, [
      { label: 'Sim', value: 'yes' },
      { label: 'Não', value: 'no' },
      { label: 'Voltar ao treino', value: '' },
    ], 'Ao responder, o treino termina.');
    if (!answer) return;
    abs = answer === 'yes';
  } else {
    const answer = await ask('Terminar treino?', [
      { label: 'Terminar treino', value: 'finish', primary: true },
      { label: 'Voltar ao treino', value: '' },
    ]);
    if (!answer) return;
  }

  try {
    await finishWorkout(state.workout, abs);
  } catch (error) {
    showSaveError(error);
    return;
  }
  leave();
}
