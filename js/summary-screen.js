// Resumo no fim do treino: aparece logo depois de "Terminar treino", com o
// treino já gravado. Duração, total de séries, recordes e, por exercício,
// as séries comparadas com a sessão anterior da mesma variante, com notas
// para a próxima vez. Se o nº de séries de algum exercício diferiu do treino
// guardado, oferece-se para o atualizar. "Concluir" volta ao início.
//
// Os cálculos vêm de progress.js; aqui só se desenha.

import { workoutName, workoutExercises, routineIdOf, getAllWorkouts, durationMs } from './workouts.js';
import {
  DEFAULT_VARIANT,
  variantOf,
  findPrevious,
  compareSetDetail,
  shouldIncrease,
  recordsByWorkout,
  countSets,
  setCountChanges,
} from './progress.js';
import { hasVariants, variantName, exerciseName, withTarget } from './library.js';
import { findRoutine, updateRoutineSets } from './routines.js';
import {
  formatLongDate,
  formatDate,
  formatMinutes,
  formatKg,
  formatSet,
  formatSets,
  capitalize,
  roundKg,
  escapeHtml,
} from './format.js';
import { tell } from './dialog.js';

const section = document.getElementById('summary');

const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

// Cada série comparada com a do mesmo número na sessão anterior. Só as
// subidas usam a cor de destaque (é progresso); igual e descer ficam em cinzento.
const COMPARISON = {
  kg: '<span class="cmp cmp-up">↑ peso</span>',
  reps: '<span class="cmp cmp-up">↑ reps</span>',
  same: '<span class="cmp" role="img" aria-label="Igual à sessão anterior">=</span>',
  down: '<span class="cmp" role="img" aria-label="Pior do que na sessão anterior">↓</span>',
};

/**
 * Desenha o resumo do treino `workoutId` (já terminado e gravado).
 * `onDone()` volta à página inicial.
 */
export async function renderSummary(workoutId, { onDone }) {
  const workouts = await getAllWorkouts();
  const index = workouts.findIndex((w) => w.id === workoutId);
  const workout = workouts[index];
  if (!workout) {
    // Não devia acontecer (acabou de ser gravado), mas não deixa o ecrã vazio.
    section.innerHTML = `
      <div class="card"><p class="secondary">Este treino já não existe.</p></div>
      <nav class="bottom-bar"><button class="btn btn-primary" id="summary-done">Concluir</button></nav>`;
    section.querySelector('#summary-done').addEventListener('click', onDone);
    return;
  }

  // Exercícios planeados neste treino, com o alvo que tinham quando começou.
  const planned = new Map(workoutExercises(workout).map((e) => [e.id, e]));
  const targetFor = (id) => planned.get(id) ?? withTarget({ id });
  const records = recordsByWorkout(workouts).get(workout.id) ?? [];

  // A sessão anterior de cada exercício é a última antes deste treino
  // (index), na mesma variante.
  const exercisesHtml =
    workout.exercises.length > 0
      ? workout.exercises
          .map((entry) => {
            const variant = variantOf(entry);
            return exerciseHtml(
              entry,
              targetFor(entry.id),
              findPrevious(workouts, entry.id, variant, index),
              records.find((r) => r.exerciseId === entry.id && r.variant === variant),
            );
          })
          .join('')
      : '<div class="card"><p class="secondary">Nenhuma série registada.</p></div>';

  // Nº de séries diferente do treino guardado (o de agora, não a cópia
  // deste treino). Se o treino guardado foi apagado, não há pergunta.
  const saved = findRoutine(routineIdOf(workout));
  const changes = saved ? setCountChanges(workout, saved.exercises.map(withTarget)) : [];

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Treino concluído</h1>
      <p class="caption">${escapeHtml(workoutName(workout))} · ${capitalize(formatLongDate(new Date(workout.startedAt)))}</p>
    </header>
    ${overviewHtml(workout, records.length, [...planned.values()])}
    ${changes.length > 0 ? updateHtml(saved, changes) : ''}
    ${exercisesHtml}
    <nav class="bottom-bar">
      <button class="btn btn-primary" id="summary-done">Concluir</button>
    </nav>
  `;

  section.querySelector('#summary-done').addEventListener('click', onDone);
  section.querySelector('#summary-update')?.addEventListener('click', (event) => updateRoutine(event, saved, changes));
}

/** Duração, total de séries, recordes, abdominais e os exercícios não registados. */
function overviewHtml(workout, recordCount, planned) {
  const parts = [formatMinutes(durationMs(workout)), plural(countSets(workout), 'série', 'séries')];
  if (recordCount > 0) {
    parts.push(`<span class="accent-text">${plural(recordCount, 'recorde', 'recordes')}</span>`);
  }

  // abs é null nos treinos sem abdominais no fim.
  const absLine =
    workout.abs !== null
      ? `<p class="caption">${escapeHtml(exerciseName('abs'))}: ${workout.abs ? 'sim' : 'não'}</p>`
      : '';
  const skipped = planned.filter((e) => !workout.exercises.some((entry) => entry.id === e.id));
  const skippedLine =
    skipped.length > 0
      ? `<p class="caption">Não registados: ${skipped.map((e) => escapeHtml(e.name)).join(', ')}</p>`
      : '';

  return `
    <div class="card">
      <p class="tabular">${parts.join(' · ')}</p>
      ${absLine}
      ${skippedLine}
    </div>`;
}

// ---------- Atualizar o treino guardado ----------

function updateHtml(routine, changes) {
  const lines = changes
    .map(
      (c) => `<p class="caption tabular">${escapeHtml(exerciseName(c.id))}: ${plural(c.done, 'série', 'séries')} (o treino tem ${c.planned})</p>`,
    )
    .join('');
  return `
    <div class="card" id="summary-update-card">
      <p>Fizeste outro número de séries do que o treino “${escapeHtml(routine.name)}” tem.</p>
      ${lines}
      <button class="btn" id="summary-update">Atualizar treino</button>
    </div>`;
}

/** "Atualizar treino": grava o nº de séries feito no treino guardado. */
async function updateRoutine(event, routine, changes) {
  event.currentTarget.disabled = true;
  let updated;
  try {
    updated = await updateRoutineSets(
      routine.id,
      changes.map((c) => ({ id: c.id, sets: c.done })),
    );
  } catch (error) {
    console.error(error);
    event.currentTarget.disabled = false;
    tell('Não foi possível gravar', error.message);
    return;
  }
  const card = section.querySelector('#summary-update-card');
  if (!card) return; // o ecrã mudou entretanto
  card.innerHTML = updated
    ? `<p class="secondary">Treino “${escapeHtml(updated.name)}” atualizado.</p>`
    : '<p class="secondary">Este treino já não existe.</p>';
}

// ---------- Exercícios ----------

/** Nome da variante, nos exercícios que têm várias (ou se for outra que não a padrão). */
function variantLabel(exerciseId, variant) {
  return hasVariants(exerciseId) || variant !== DEFAULT_VARIANT ? variantName(exerciseId, variant) : '';
}

/** `exercise`: o exercício com o alvo deste treino. */
function exerciseHtml(entry, exercise, previous, record) {
  // Ex.: "Be-Fit · 2 × 6–8"
  const target = [variantLabel(entry.id, variantOf(entry)), `${exercise.sets} × ${exercise.repMin}–${exercise.repMax}`]
    .filter(Boolean)
    .map(escapeHtml)
    .join(' · ');
  const previousText = previous
    ? `Anterior (${formatDate(previous.date)}): ${formatSets(previous.sets)}`
    : 'Primeira vez neste exercício';
  const recordTag = record
    ? `<span class="tag tag-accent">Recorde · +${formatKg(roundKg(record.kg - record.previousKg))} kg</span>`
    : '';
  // Nota para a próxima vez, com a regra do ecrã de treino (dupla progressão).
  const note = shouldIncrease({ sets: entry.sets }, exercise)
    ? '<p class="caption">Próxima vez: <span class="increase">↑ Sobe o peso</span></p>'
    : '';

  const sets = entry.sets
    .map((set, i) => {
      const comparison = compareSetDetail(set, previous?.sets[i]);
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
      <p class="caption tabular">${target}</p>
      <p class="caption tabular">${previousText}</p>
      <ul class="set-list set-list-wide">${sets}</ul>
      ${note}
    </div>`;
}
