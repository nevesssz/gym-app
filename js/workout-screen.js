// Ecrã de treino: cronómetro, exercício atual, séries e navegação.
//
// Regras (combinadas antes de implementar):
//  - Cada alteração (− / + ou escrita manual) grava logo o exercício.
//  - "Próximo" grava os valores que estão à vista (mesmo pré-preenchidos).
//  - "Saltar" avança sem gravar os valores pré-preenchidos.
//  - Uma série só conta se tiver peso e pelo menos 1 rep.
//  - Variantes: o previous, os valores pré-preenchidos e o "sobe o peso" são
//    os da variante escolhida (os pesos não se comparam entre variantes).
//  - Séries + / −: valem só para esta sessão (o treino guardado não muda).
//    "−" tira a última; se tinha valores, mostra "Série removida · Desfazer".

import {
  MAX_SETS,
  routineOf,
  workoutName,
  workoutExercises,
  getAllWorkouts,
  rowCount,
  initialRows,
  setExerciseSets,
  saveWorkout,
  finishWorkout,
  getActiveIndex,
  setActiveIndex,
  getSetCounts,
  saveSetCounts,
} from './workouts.js';
import { findPrevious, shouldIncrease, variantOf, lastUsedVariant } from './progress.js';
import { variantsOf, stepFor, addVariant, exerciseName } from './library.js';
import {
  formatDuration,
  formatDate,
  formatKg,
  formatSets,
  parseNumber,
  roundKg,
  escapeHtml,
} from './format.js';
import { ask, askForm, tell } from './dialog.js';
import { showToast, hideToast } from './toast.js';

const section = document.getElementById('workout');

// Estado do ecrã enquanto está aberto.
let state = null;
// {
//   workout,    registo do treino em curso (é este objeto que se grava)
//   history,    os outros treinos (para o "previous"), sem o atual
//   exercises,  exercícios planeados neste treino, pela ordem e com o alvo
//   index,      exercício atual
//   variant,    variante do exercício atual
//   chosen,     variantes escolhidas no seletor e ainda sem séries: { exerciseId: variant }
//   setCounts,  séries escolhidas com − / + neste treino: { exerciseId: n }
//   rows,       valores à vista: [{ kg, reps }, ...] (null = vazio)
//   timerId,
//   onExit,     função chamada ao sair: onExit(workout) se o treino acabou
//               de terminar (abre o resumo), onExit(null) com "‹ Sair"
// }

/** Abre o ecrã de treino para `workout`. */
export async function openWorkout(workout, { onExit }) {
  const all = await getAllWorkouts();
  // A lista guardada no próprio treino quando começou (treinos antigos: a
  // do treino guardado com o mesmo id, ver routineOf).
  const exercises = workoutExercises(workout);
  const savedIndex = await getActiveIndex(workout.id);
  const setCounts = await getSetCounts(workout.id);

  state = {
    workout,
    history: all.filter((w) => w.id !== workout.id),
    exercises,
    index: Math.min(savedIndex, exercises.length - 1),
    variant: null,
    chosen: {},
    setCounts,
    rows: [],
    timerId: null,
    onExit,
  };

  section.innerHTML = `
    <header class="wk-header">
      <button class="btn-ghost" id="wk-home">‹ Sair</button>
      <span class="tag tabular wk-progress"><span id="wk-name"></span><span id="wk-count"></span></span>
      <span class="timer tabular" id="wk-timer" aria-label="Duração do treino">00:00</span>
    </header>
    <div class="wk-body" id="wk-body"></div>
    <nav class="bottom-bar wk-nav">
      <button class="btn" id="wk-prev">Anterior</button>
      <button class="btn" id="wk-skip">Saltar</button>
      <button class="btn btn-primary" id="wk-next">Próximo</button>
    </nav>
  `;

  section.querySelector('#wk-home').addEventListener('click', () => leave());
  section.querySelector('#wk-prev').addEventListener('click', () => goTo(state.index - 1));
  section.querySelector('#wk-skip').addEventListener('click', skip);
  section.querySelector('#wk-next').addEventListener('click', next);

  // Os botões e campos das séries são recriados a cada exercício, por isso
  // os eventos são apanhados no contentor (delegação de eventos).
  const body = section.querySelector('#wk-body');
  body.addEventListener('click', onStepClick);
  body.addEventListener('click', onSetCountClick);
  body.addEventListener('click', onAddVariantClick);
  body.addEventListener('change', onInputChange);
  body.addEventListener('change', onVariantSelect);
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

/** Sai do ecrã. `finished`: o treino acabou de terminar. */
function leave(finished = false) {
  clearInterval(state.timerId);
  hideToast(); // "Série removida · Desfazer" só vale neste ecrã
  const { onExit, workout } = state;
  state = null;
  onExit(finished ? workout : null);
}

// ---------- Desenhar o exercício atual ----------

function currentExercise() {
  return state.exercises[state.index];
}

function renderExercise() {
  const exercise = currentExercise();
  const recorded = state.workout.exercises.find((e) => e.id === exercise.id);
  // Variante: a já registada neste treino; senão a escolhida agora no
  // seletor; senão a da última sessão deste exercício.
  state.variant = recorded
    ? variantOf(recorded)
    : state.chosen[exercise.id] ?? lastUsedVariant(state.history, exercise.id);
  const previous = findPrevious(state.history, exercise.id, state.variant);
  state.rows = initialRows(rowCount(exercise, recorded, state.setCounts[exercise.id]), recorded, previous);

  const body = section.querySelector('#wk-body');
  const increase = shouldIncrease(previous, exercise)
    ? ' · <span class="increase">↑ Sobe o peso</span>'
    : '';
  // Seletor de variante, ou (sem variantes) o botão para criar a primeira.
  const variantSelect = variantSelectHtml(exercise.id);
  const addButton = variantSelect ? '' : '<button class="btn-ghost" id="wk-variant-add">+ Variante</button>';

  body.innerHTML = `
    <div class="ex-head">
      <div class="ex-title-row">
        <h2 class="title">${escapeHtml(exercise.name)}</h2>
        ${addButton}
      </div>
      <p class="target tabular">${exercise.sets} × ${exercise.repMin}–${exercise.repMax}${increase}</p>
    </div>
    ${variantSelect}
    ${previousHtml(previous)}
    <div class="sets" id="wk-sets"></div>
  `;
  renderSets();

  // Etiqueta "Upper · 3/8" no topo (um nome comprido corta-se; o contador fica).
  section.querySelector('#wk-name').textContent = workoutName(state.workout);
  section.querySelector('#wk-count').textContent = ` · ${state.index + 1}/${state.exercises.length}`;

  // Botões de navegação
  section.querySelector('#wk-prev').disabled = state.index === 0;
  section.querySelector('#wk-next').textContent = isLast() ? 'Terminar treino' : 'Próximo';
  window.scrollTo(0, 0);
}

/**
 * Seletor de variante, só se o exercício tiver variantes. A última opção
 * cria uma variante nova. Devolve '' se não houver seletor.
 */
function variantSelectHtml(exerciseId) {
  const variants = [...variantsOf(exerciseId)];
  // Variante registada que já não está na biblioteca (ex.: veio de uma
  // cópia de segurança): aparece com o id, para não se perder.
  if (!variants.some((v) => v.id === state.variant)) variants.push({ id: state.variant, name: state.variant });
  if (variants.length < 2) return '';

  const options = variants
    .map((v) => `<option value="${escapeHtml(v.id)}" ${v.id === state.variant ? 'selected' : ''}>${escapeHtml(v.name)}</option>`)
    .join('');
  return `
    <div class="select-wrap">
      <select class="select" id="wk-variant" aria-label="Variante">
        ${options}
        <option value="" data-new>＋ Nova variante…</option>
      </select>
    </div>`;
}

function previousHtml(previous) {
  if (!previous) {
    return `<div class="card previous"><p class="caption">Primeira vez neste exercício</p></div>`;
  }
  return `
    <div class="card previous">
      <p class="caption">Última vez · ${formatDate(previous.date)}</p>
      <p class="previous-sets tabular">${formatSets(previous.sets)}</p>
    </div>`;
}

/**
 * Desenha as linhas das séries (state.rows) e, por baixo, o "Séries − n +".
 * Também é chamada sozinha quando se acrescenta ou tira uma série, sem
 * redesenhar o resto do exercício nem voltar ao topo.
 */
function renderSets() {
  const n = state.rows.length;
  section.querySelector('#wk-sets').innerHTML = `
    <div class="set-fields sets-head caption">
      <span>Peso (kg)</span>
      <span>Reps</span>
    </div>
    ${state.rows.map((_, i) => setRowHtml(i)).join('')}
    <div class="set-fields set-count">
      <span class="caption">Séries neste treino</span>
      <div class="stepper">
        <button class="step" id="wk-set-remove" aria-label="Tirar a última série" ${n <= 1 ? 'disabled' : ''}>−</button>
        <span class="set-count-value tabular" aria-live="polite">${n}</span>
        <button class="step" id="wk-set-add" aria-label="Acrescentar uma série" ${n >= MAX_SETS ? 'disabled' : ''}>+</button>
      </div>
    </div>`;
  refreshInputs();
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
  // Só os − / + de uma série (os de "Séries neste treino" não têm data-set).
  const button = event.target.closest('.step[data-set]');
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
      const step = stepFor(currentExercise(), state.variant);
      setValue(i, 'kg', Math.max(0, roundKg(current + delta * step)));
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

/** Grava o exercício atual (na variante escolhida) com os valores à vista. */
function saveCurrent() {
  setExerciseSets(state.workout, currentExercise().id, state.variant, state.rows);
  saveWorkout(state.workout).catch(showSaveError);
}

// ---------- Séries + / − (só neste treino) ----------

function onSetCountClick(event) {
  if (event.target.closest('#wk-set-add')) addSet();
  else if (event.target.closest('#wk-set-remove')) removeSet();
}

/** Acrescenta uma série no fim, com o peso da última e as reps vazias. */
function addSet() {
  if (state.rows.length >= MAX_SETS) return;
  const last = state.rows[state.rows.length - 1];
  state.rows.push({ kg: last?.kg ?? null, reps: null });
  // Sem reps ainda não conta, por isso não há nada para gravar no treino.
  setCountChanged({ save: false });
}

/**
 * Tira a última série. Se tinha valores à vista (mesmo pré-preenchidos),
 * mostra "Série removida · Desfazer"; vazia, sai sem aviso.
 */
function removeSet() {
  if (state.rows.length <= 1) return;
  const exerciseId = currentExercise().id;
  // Só se grava se o exercício já estiver registado neste treino: assim
  // tirar uma série não regista os valores pré-preenchidos das outras
  // (como no "Saltar").
  const recorded = state.workout.exercises.some((e) => e.id === exerciseId);
  const removed = state.rows.pop();
  setCountChanged({ save: recorded });

  if (removed.kg === null && removed.reps === null) {
    hideToast();
    return;
  }
  showToast('Série removida', {
    actionLabel: 'Desfazer',
    onAction: () => {
      // O aviso sai ao mudar de exercício, mas por segurança confirma-se.
      if (!state || currentExercise().id !== exerciseId || state.rows.length >= MAX_SETS) return;
      state.rows.push(removed);
      setCountChanged({ save: recorded });
    },
  });
}

/**
 * Depois de mudar o nº de séries: guarda-o (para retomar igual se a app
 * fechar), redesenha as linhas e, se `save`, grava o exercício.
 */
function setCountChanged({ save }) {
  state.setCounts[currentExercise().id] = state.rows.length;
  saveSetCounts(state.workout.id, state.setCounts).catch(showSaveError);
  renderSets();
  if (save) saveCurrent();
}

// ---------- Variantes ----------

function onVariantSelect(event) {
  const select = event.target;
  if (select.id !== 'wk-variant') return;
  if (select.selectedOptions[0]?.hasAttribute('data-new')) {
    select.value = state.variant; // fica na atual enquanto se escreve o nome
    createVariant();
    return;
  }
  changeVariant(select.value);
}

function onAddVariantClick(event) {
  if (event.target.closest('#wk-variant-add')) createVariant();
}

/**
 * Muda a variante do exercício atual.
 *  - Sem séries registadas neste treino: o previous, os valores e o "sobe o
 *    peso" passam a ser os da nova variante.
 *  - Com séries registadas: os valores ficam e passam para a nova variante
 *    (caso típico: esqueceu-se de mudar a variante antes de registar).
 *    Grava logo, como qualquer outra alteração.
 */
function changeVariant(variant) {
  const exercise = currentExercise();
  state.chosen[exercise.id] = variant;
  if (state.workout.exercises.some((e) => e.id === exercise.id)) {
    state.variant = variant;
    saveCurrent();
  }
  renderExercise();
}

/** Pergunta o nome (e o incremento de peso) e cria uma variante do exercício atual. */
async function createVariant() {
  const exercise = currentExercise();
  const existing = variantsOf(exercise.id);

  const values = await askForm(
    'Nova variante',
    [
      { name: 'name', label: 'Nome', placeholder: 'Ex.: Ginásio do trabalho' },
      { name: 'step', label: 'Incremento de peso (kg)', value: formatKg(exercise.step), inputmode: 'decimal' },
    ],
    {
      detail: `${exercise.name} noutro ginásio ou noutra máquina. Os pesos desta variante contam à parte.`,
      confirmLabel: 'Criar variante',
      validate: ({ name, step }) => {
        if (!name) return 'Escreve um nome.';
        if (existing.some((v) => v.name.toLowerCase() === name.toLowerCase())) {
          return 'Já existe uma variante com esse nome.';
        }
        if (!parseNumber(step)) return 'O incremento tem de ser um número maior do que 0.';
        return '';
      },
    },
  );
  // Cancelado, ou o ecrã mudou entretanto.
  if (!values || !state || currentExercise().id !== exercise.id) return;

  let variant;
  try {
    variant = await addVariant(exercise.id, { name: values.name, step: roundKg(parseNumber(values.step)) });
  } catch (error) {
    showSaveError(error);
    return;
  }
  changeVariant(variant.id);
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
  hideToast(); // o "Desfazer" era do exercício anterior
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

  if (routineOf(state.workout).abs) {
    // Treino com os abdominais no fim (opcionais): feito / não feito.
    const answer = await ask(`${exerciseName('abs')}?`, [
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
  leave(true); // abre o resumo
}
