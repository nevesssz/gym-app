// Regras dos treinos, sem nada de interface (não toca no DOM).
// Tudo o que precisa de dados guardados passa por aqui.

import * as db from './db.js';

export const TYPE_LABELS = { upper: 'Upper', lower: 'Lower' };

/** Objetivo semanal de treinos (ver CLAUDE.md: 4 por semana). */
export const WEEKLY_GOAL = 4;

// ---------- Plano ----------

let plan = null;

/** Lê o plan.json (a fonte de verdade do plano de treino). */
export async function loadPlan() {
  // 'no-cache' = o browser confirma sempre com o servidor se há versão nova.
  const response = await fetch('plan.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`plan.json: HTTP ${response.status}`);
  plan = await response.json();
  return plan;
}

export function getPlan() {
  return plan;
}

/** Lista de exercícios de um tipo de treino ('upper' ou 'lower'). */
export function exercisesFor(type) {
  return plan[type];
}

// ---------- Consultas (funções puras sobre a lista de treinos) ----------

/**
 * Todos os treinos, do mais antigo para o mais recente.
 * O IndexedDB devolve-os ordenados pela chave, e a chave é a data ISO de
 * início em UTC, que ordenada como texto fica também por ordem cronológica.
 */
export function getAllWorkouts() {
  return db.getAll('workouts');
}

/** Treino por terminar (endedAt null), ou null se não houver. */
export function findActiveWorkout(workouts) {
  return workouts.findLast((w) => w.endedAt === null) ?? null;
}

/** Último treino concluído, ou null. */
export function findLastCompleted(workouts) {
  return workouts.findLast((w) => w.endedAt !== null) ?? null;
}

/** Sugere o tipo oposto ao do último treino concluído (Upper se não houver). */
export function suggestType(workouts) {
  const last = findLastCompleted(workouts);
  if (!last) return 'upper';
  return last.type === 'upper' ? 'lower' : 'upper';
}

/** Segunda-feira às 00:00 (hora local) da semana de `date`. */
export function startOfWeek(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (monday.getDay() + 6) % 7; // getDay(): 0 = domingo
  monday.setDate(monday.getDate() - daysSinceMonday);
  return monday;
}

/** Número de treinos terminados desde segunda-feira desta semana. */
export function countThisWeek(workouts, now = new Date()) {
  const start = startOfWeek(now);
  return workouts.filter((w) => w.endedAt !== null && new Date(w.startedAt) >= start).length;
}

/**
 * "Previous": as séries da sessão mais recente em que este exercício foi
 * registado. `workouts` não deve incluir o treino em curso.
 * Devolve { date, sets } ou null se for a primeira vez.
 */
export function findPrevious(workouts, exerciseId) {
  for (let i = workouts.length - 1; i >= 0; i--) {
    const entry = workouts[i].exercises.find((e) => e.id === exerciseId);
    if (entry && entry.sets.length > 0) {
      return { date: workouts[i].startedAt, sets: entry.sets };
    }
  }
  return null;
}

/**
 * Dupla progressão: "sobe o peso" se na última sessão foram feitas todas as
 * séries do plano e todas chegaram a repMax.
 */
export function shouldIncrease(previous, exercise) {
  if (!previous) return false;
  return (
    previous.sets.length >= exercise.sets &&
    previous.sets.every((s) => s.reps >= exercise.repMax)
  );
}

/**
 * Valores que aparecem nas linhas de um exercício ao abri-lo.
 *  - Se já foi registado neste treino: os valores registados.
 *  - Senão: os da última sessão (previous).
 *  - Se for a primeira vez: tudo vazio (null).
 * Devolve sempre exatamente `exercise.sets` linhas { kg, reps }.
 */
export function initialRows(exercise, recorded, previous) {
  const rows = [];
  for (let i = 0; i < exercise.sets; i++) {
    if (recorded) {
      // Série que não chegou a ser registada: mantém o peso, reps vazias.
      const last = recorded.sets[recorded.sets.length - 1];
      const s = recorded.sets[i];
      rows.push(s ? { kg: s.kg, reps: s.reps } : { kg: last.kg, reps: null });
    } else if (previous) {
      // Se da última vez houve menos séries, repete a última.
      const s = previous.sets[i] ?? previous.sets[previous.sets.length - 1];
      rows.push({ kg: s.kg, reps: s.reps });
    } else {
      rows.push({ kg: null, reps: null });
    }
  }
  return rows;
}

/**
 * Atualiza (no objeto `workout`) as séries de um exercício a partir das
 * linhas do ecrã. Só contam séries com peso preenchido e pelo menos 1 rep.
 * Se nenhuma contar, o exercício sai do treino.
 */
export function setExerciseSets(workout, exerciseId, rows) {
  const sets = rows
    .filter((r) => r.kg !== null && r.reps !== null && r.reps > 0)
    .map((r) => ({ kg: r.kg, reps: r.reps }));

  const exercises = workout.exercises.filter((e) => e.id !== exerciseId);
  if (sets.length > 0) exercises.push({ id: exerciseId, sets });

  // Mantém os exercícios pela ordem do plano.
  const order = exercisesFor(workout.type).map((e) => e.id);
  exercises.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  workout.exercises = exercises;
}

export function durationMs(workout) {
  const end = workout.endedAt ? new Date(workout.endedAt) : new Date();
  return end - new Date(workout.startedAt);
}

// ---------- Gravação ----------

export async function createWorkout(type) {
  const now = new Date().toISOString();
  const workout = {
    id: now,
    type,
    startedAt: now,
    endedAt: null,
    exercises: [],
    abs: null,
  };
  await db.put('workouts', workout);
  return workout;
}

export function saveWorkout(workout) {
  return db.put('workouts', workout);
}

/** `abs`: true/false nos treinos de lower; ignorado (fica null) em upper. */
export async function finishWorkout(workout, abs) {
  workout.endedAt = new Date().toISOString();
  workout.abs = workout.type === 'lower' ? abs : null;
  await db.put('workouts', workout);
  await db.remove('meta', 'activeExercise');
}

export async function discardWorkout(workout) {
  await db.remove('workouts', workout.id);
  await db.remove('meta', 'activeExercise');
}

/** Grava vários treinos de uma vez (mesmo id = substitui). */
export function importWorkouts(workouts) {
  return db.putMany('workouts', workouts);
}

// ---------- Posição no treino em curso (store meta) ----------
// Guarda em que exercício ia o treino em curso, para retomar no sítio certo
// se a app fechar. Fica fora do registo do treino para não mexer no modelo.

export async function getActiveIndex(workoutId) {
  const entry = await db.get('meta', 'activeExercise');
  return entry && entry.value.workoutId === workoutId ? entry.value.index : 0;
}

export function setActiveIndex(workoutId, index) {
  return db.put('meta', { key: 'activeExercise', value: { workoutId, index } });
}
