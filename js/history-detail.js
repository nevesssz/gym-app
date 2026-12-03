// Detalhe de um treino (aberto no Histórico ou num dia do calendário das
// Estatísticas): as séries de cada exercício comparadas com a sessão
// anterior, os recordes batidos e o resumo das reps.
// Também se editam as séries e se apaga o treino (com "Desfazer").
//
// Os cálculos vêm de progress.js; aqui só se desenha.
// A comparação e os recordes são sempre com a mesma variante do exercício.

import {
  workoutName,
  workoutExercises,
  getAllWorkouts,
  saveWorkout,
  deleteWorkout,
  validSets,
  durationMs,
} from './workouts.js';
import {
  DEFAULT_VARIANT,
  variantOf,
  lastUsedVariant,
  findPrevious,
  compareSet,
  recordsByWorkout,
  repRangeSummary,
  countSets,
} from './progress.js';
import { variantsOf, hasVariants, variantName, exerciseName, libraryExercise, withTarget } from './library.js';
import {
  formatLongDate,
  formatDate,
  formatTime,
  formatMinutes,
  formatKg,
  formatSet,
  formatSets,
  capitalize,
  parseNumber,
  roundKg,
  escapeHtml,
} from './format.js';
import { tell } from './dialog.js';

const section = document.getElementById('detail');

const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

// Setas da comparação com a sessão anterior. Só a subida usa a cor de
// destaque (é progresso); descer e igual ficam em cinzento.
const COMPARISON = {
  up: '<span class="cmp cmp-up" role="img" aria-label="Melhor do que na sessão anterior">↑</span>',
  down: '<span class="cmp" role="img" aria-label="Pior do que na sessão anterior">↓</span>',
  same: '<span class="cmp" role="img" aria-label="Igual à sessão anterior">=</span>',
};

// Estado do ecrã: { id, editing, backLabel, onBack, onDeleted }
let state = null;

/**
 * Abre o detalhe do treino `id`, a partir do Histórico ou das Estatísticas.
 * `backLabel` é o texto do botão de voltar ("‹ Histórico", "‹ Estatísticas");
 * `onBack()` volta ao ecrã de onde se veio; `onDeleted(workout)` é chamado
 * depois de o treino ser apagado (quem chama mostra o "Desfazer").
 */
export async function openWorkoutDetail(id, { backLabel = '‹ Histórico', onBack, onDeleted }) {
  state = { id, editing: false, backLabel, onBack, onDeleted };
  await render();
}

async function render() {
  const workouts = await getAllWorkouts();
  const index = workouts.findIndex((w) => w.id === state.id);

  if (index === -1) {
    // Ex.: apagado noutro separador do browser.
    section.innerHTML = `
      <header class="screen-head">
        <button class="btn-ghost back" id="detail-back">${state.backLabel}</button>
      </header>
      <div class="card"><p class="secondary">Este treino já não existe.</p></div>`;
    section.querySelector('#detail-back').addEventListener('click', state.onBack);
  } else if (state.editing) {
    renderEdit(workouts, index);
  } else {
    renderView(workouts, index);
  }
  window.scrollTo(0, 0);
}

function dateLine(workout) {
  const date = capitalize(formatLongDate(new Date(workout.startedAt)));
  return `${date} · <span class="tabular">${formatTime(workout.startedAt)}</span>`;
}

/**
 * Exercícios planeados no treino, com o alvo que tinham quando foi feito:
 * devolve uma função id -> exercício. Um exercício registado que não estava
 * planeado usa o alvo da biblioteca; fora da biblioteca, null (sem alvo).
 */
function plannedLookup(workout) {
  const planned = new Map(workoutExercises(workout).map((e) => [e.id, e]));
  return (id) => planned.get(id) ?? (libraryExercise(id) ? withTarget({ id }) : null);
}

// ---------- Ver ----------

function renderView(workouts, index) {
  const workout = workouts[index];
  const records = recordsByWorkout(workouts).get(workout.id) ?? [];
  const totalSets = countSets(workout);
  const exerciseFor = plannedLookup(workout);
  const reps = repRangeSummary(workout, exerciseFor);

  const summary = [formatMinutes(durationMs(workout)), plural(totalSets, 'série', 'séries')];
  if (records.length > 0) {
    summary.push(`<span class="accent-text">${plural(records.length, 'recorde', 'recordes')}</span>`);
  }

  const repsLine =
    totalSets > 0
      ? `<p class="caption tabular">Reps: ${reps.below} abaixo · ${reps.within} dentro · ${reps.above} acima do intervalo</p>`
      : '';
  // abs é null nos treinos sem abdominais no fim.
  const absLine =
    workout.abs !== null
      ? `<p class="caption">${escapeHtml(exerciseName('abs'))}: ${workout.abs ? 'sim' : 'não'}</p>`
      : '';

  // A sessão anterior de cada exercício é a última ANTES deste treino
  // (index), na mesma variante.
  const exercisesHtml =
    workout.exercises.length > 0
      ? workout.exercises
          .map((entry) => {
            const variant = variantOf(entry);
            return exerciseHtml(
              entry,
              exerciseFor(entry.id),
              findPrevious(workouts, entry.id, variant, index),
              records.find((r) => r.exerciseId === entry.id && r.variant === variant),
            );
          })
          .join('')
      : '<div class="card"><p class="secondary">Nenhuma série registada.</p></div>';

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="detail-back">${state.backLabel}</button>
      <h1 class="title">${escapeHtml(workoutName(workout))}</h1>
      <p class="caption">${dateLine(workout)}</p>
    </header>
    <div class="card">
      <p class="tabular">${summary.join(' · ')}</p>
      ${repsLine}
      ${absLine}
    </div>
    ${exercisesHtml}
    <div class="actions">
      <button class="btn" id="detail-edit">Editar séries</button>
      <button class="btn" id="detail-delete">Apagar treino</button>
    </div>
  `;

  section.querySelector('#detail-back').addEventListener('click', state.onBack);
  section.querySelector('#detail-edit').addEventListener('click', () => {
    state.editing = true;
    render();
  });
  section.querySelector('#detail-delete').addEventListener('click', async (event) => {
    // Apaga logo, sem pedir confirmação: o "Desfazer" (em app.js) repõe-no.
    event.currentTarget.disabled = true;
    try {
      await deleteWorkout(workout);
    } catch (error) {
      console.error(error);
      tell('Não foi possível apagar', error.message);
      return;
    }
    state.onDeleted(workout);
  });
}

/** Nome da variante, nos exercícios que têm várias (ou se for outra que não a padrão). */
function variantLabel(exerciseId, variant) {
  return hasVariants(exerciseId) || variant !== DEFAULT_VARIANT ? variantName(exerciseId, variant) : '';
}

/** "3 × 6–8" (o alvo no treino, ou o da biblioteca), ou '' se não houver. */
function targetText(exercise) {
  return exercise?.repMax ? `${exercise.sets} × ${exercise.repMin}–${exercise.repMax}` : '';
}

/** `exercise`: o exercício com o alvo (plannedLookup), ou null. */
function exerciseHtml(entry, exercise, previous, record) {
  // Ex.: "Be-Fit · 3 × 6–8"
  const target = [variantLabel(entry.id, variantOf(entry)), targetText(exercise)]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' · ');
  const previousText = previous
    ? `Anterior (${formatDate(previous.date)}): ${formatSets(previous.sets)}`
    : 'Primeira vez neste exercício';
  const recordTag = record
    ? `<span class="tag tag-accent">Recorde · +${formatKg(roundKg(record.kg - record.previousKg))} kg</span>`
    : '';

  // Série n comparada com a série n da sessão anterior.
  const sets = entry.sets
    .map((set, i) => {
      const comparison = compareSet(set, previous?.sets[i]);
      return `
        <li>
          <span class="caption tabular">${i + 1}</span>
          <span class="tabular">${formatSet(set)}</span>
          ${comparison ? COMPARISON[comparison] : '<span></span>'}
        </li>`;
    })
    .join('');

  return `
    <div class="card">
      <div class="card-head">
        <h2 class="ex-title">${escapeHtml(exerciseName(entry.id))}</h2>
        ${recordTag}
      </div>
      ${target ? `<p class="caption tabular">${target}</p>` : ''}
      <p class="caption tabular">${previousText}</p>
      <ul class="set-list">${sets}</ul>
    </div>`;
}

// ---------- Editar ----------
// Campos simples (sem − / +): não se está a meio do treino. Mostra todos os
// exercícios planeados nesse treino, mesmo os que não foram registados, para
// se poder acrescentar um que ficou esquecido. Só grava ao carregar em "Guardar".

function renderEdit(workouts, index) {
  const workout = workouts[index];
  const exerciseFor = plannedLookup(workout);
  const plannedIds = workoutExercises(workout).map((e) => e.id);
  // Exercícios registados que não estavam planeados também aparecem.
  const extraIds = workout.exercises.map((e) => e.id).filter((id) => !plannedIds.includes(id));
  const blocks = [...plannedIds, ...extraIds]
    .map((id) => {
      const entry = workout.exercises.find((e) => e.id === id);
      // Exercício que não foi registado: a variante usada antes deste treino.
      const variant = entry ? variantOf(entry) : lastUsedVariant(workouts, id, index);
      return editExerciseHtml(id, exerciseFor(id), entry, variant);
    })
    .join('');

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Editar séries</h1>
      <p class="caption">${escapeHtml(workoutName(workout))} · ${dateLine(workout)}</p>
    </header>
    <p class="caption">Séries sem peso ou sem reps não são guardadas.</p>
    <div class="edit-form">${blocks}</div>
    <nav class="bottom-bar bottom-bar-tabbar edit-bar">
      <button class="btn" id="edit-cancel">Cancelar</button>
      <button class="btn btn-primary" id="edit-save">Guardar</button>
    </nav>
  `;

  const form = section.querySelector('.edit-form');
  form.addEventListener('click', onEditClick);
  form.addEventListener('focusin', (event) => {
    if (event.target.classList.contains('num')) event.target.select();
  });
  form.addEventListener('keydown', (event) => {
    // "Enter" / "OK" no teclado fecha o teclado.
    if (event.key === 'Enter' && event.target.classList.contains('num')) event.target.blur();
  });

  section.querySelector('#edit-cancel').addEventListener('click', () => {
    state.editing = false;
    render();
  });
  section.querySelector('#edit-save').addEventListener('click', () => save(workout));
}

function editExerciseHtml(id, exercise, entry, variant) {
  const target = targetText(exercise);
  const rows = (entry?.sets ?? []).map(editRowHtml).join('');

  return `
    <div class="card edit-exercise" data-exercise="${escapeHtml(id)}" data-variant="${escapeHtml(variant)}">
      <div class="card-head">
        <h2 class="ex-title">${escapeHtml(exerciseName(id))}</h2>
        <span class="caption tabular">${target}</span>
      </div>
      ${editVariantHtml(id, variant)}
      <div class="edit-row edit-labels caption" aria-hidden="true">
        <span>Peso (kg)</span><span>Reps</span><span></span>
      </div>
      <div class="edit-sets">${rows}</div>
      <button class="btn-ghost add-set">+ Acrescentar série</button>
    </div>`;
}

/**
 * Seletor de variante de um exercício (só se tiver variantes), para
 * corrigir um treino registado na variante errada. '' se não houver.
 */
function editVariantHtml(id, variant) {
  const variants = [...variantsOf(id)];
  if (!variants.some((v) => v.id === variant)) variants.push({ id: variant, name: variant });
  if (variants.length < 2) return '';

  const options = variants
    .map((v) => `<option value="${escapeHtml(v.id)}" ${v.id === variant ? 'selected' : ''}>${escapeHtml(v.name)}</option>`)
    .join('');
  return `
    <div class="select-wrap">
      <select class="select edit-variant" aria-label="Variante de ${escapeHtml(exerciseName(id))}">${options}</select>
    </div>`;
}

function editRowHtml(set = null) {
  const kg = set ? formatKg(set.kg) : '';
  const reps = set ? set.reps : '';
  return `
    <div class="edit-row">
      <input class="num" data-field="kg" inputmode="decimal" autocomplete="off"
             enterkeyhint="done" placeholder="kg" aria-label="Peso (kg)" value="${kg}">
      <input class="num" data-field="reps" inputmode="numeric" autocomplete="off"
             enterkeyhint="done" placeholder="reps" aria-label="Reps" value="${reps}">
      <button class="step remove-set" aria-label="Remover série">×</button>
    </div>`;
}

function onEditClick(event) {
  const remove = event.target.closest('.remove-set');
  if (remove) {
    remove.closest('.edit-row').remove();
    return;
  }

  const add = event.target.closest('.add-set');
  if (add) {
    // A série nova começa com o peso da última (é o mais comum); reps vazias.
    const list = add.closest('.edit-exercise').querySelector('.edit-sets');
    const lastKg = list.querySelector('.edit-row:last-child [data-field="kg"]')?.value ?? '';
    list.insertAdjacentHTML('beforeend', editRowHtml());
    const row = list.lastElementChild;
    row.querySelector('[data-field="kg"]').value = lastKg;
    row.querySelector(lastKg ? '[data-field="reps"]' : '[data-field="kg"]').focus();
  }
}

async function save(workout) {
  const exercises = [];

  for (const block of section.querySelectorAll('.edit-exercise')) {
    const rows = [];
    for (const row of block.querySelectorAll('.edit-sets .edit-row')) {
      const kgInput = row.querySelector('[data-field="kg"]');
      const repsInput = row.querySelector('[data-field="reps"]');
      const kg = parseNumber(kgInput.value);
      const reps = parseNumber(repsInput.value);

      // Texto que não é um número: avisa em vez de o ignorar em silêncio.
      for (const [input, value] of [[kgInput, kg], [repsInput, reps]]) {
        if (input.value.trim() !== '' && value === null) {
          await tell('Valor inválido', `"${input.value}" não é um número.`);
          input.focus();
          return;
        }
      }
      rows.push({
        kg: kg === null ? null : roundKg(kg),
        reps: reps === null ? null : Math.round(reps),
      });
    }

    const sets = validSets(rows);
    // A variante do seletor ou, se não houver seletor, a que já tinha.
    const variant = block.querySelector('.edit-variant')?.value ?? block.dataset.variant;
    if (sets.length > 0) exercises.push({ id: block.dataset.exercise, variant, sets });
  }

  workout.exercises = exercises;
  try {
    await saveWorkout(workout);
  } catch (error) {
    console.error(error);
    tell('Não foi possível gravar', error.message);
    return;
  }
  state.editing = false;
  await render();
}
