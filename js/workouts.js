// Regras dos treinos, sem nada de interface (não toca no DOM).
// Tudo o que precisa de dados guardados passa por aqui.

import * as db from './db.js';
import { dateStamp } from './format.js';
import { withTarget } from './library.js';
import { findRoutine, snapshotOf } from './routines.js';

/** Objetivo semanal de treinos (ver CLAUDE.md: 4 por semana). */
export const WEEKLY_GOAL = 4;

/** Dias de descanso seguidos que não fazem perder os foguinhos (ver CLAUDE.md). */
export const REST_DAYS_ALLOWED = 2;

// ---------- O que estava planeado num treino feito ----------
// Os registos novos guardam em `routine` uma cópia do treino que se fez
// (nome, exercícios e alvo de cada um). Os de antes dos treinos
// personalizados só têm `type` ('upper' / 'lower'): o resto deduz-se daí, ao
// ler. Esses registos nunca são reescritos.

/** Nomes dos treinos de antes dos treinos personalizados (registos com "type"). */
const LEGACY_NAMES = { upper: 'Upper', lower: 'Lower' };

/** Id do treino guardado de onde veio um treino feito ('upper' / 'lower' nos antigos). */
export function routineIdOf(workout) {
  return workout.routine?.id ?? workout.type;
}

/**
 * O que estava planeado num treino feito:
 * { id, name, abs, exercises: [{ id, sets, repMin, repMax }] }.
 * Nos registos antigos (só com "type"): o nome "Upper" / "Lower", os
 * abdominais só no lower e os exercícios do treino guardado com o mesmo id
 * (ou, se já não existir, os que foram registados).
 */
export function routineOf(workout) {
  if (workout.routine) return workout.routine;
  const type = workout.type;
  const saved = findRoutine(type);
  const entries = saved ? saved.exercises : workout.exercises.map((e) => ({ id: e.id }));
  return snapshotOf({ id: type, name: LEGACY_NAMES[type] ?? type, abs: type === 'lower' }, entries);
}

/** Nome do treino feito (o do dia em que foi feito). */
export function workoutName(workout) {
  return workout.routine?.name ?? LEGACY_NAMES[workout.type] ?? workout.type;
}

/** Exercícios planeados num treino feito, com nome e alvo, pela ordem: [{ id, name, step, sets, repMin, repMax, ... }]. */
export function workoutExercises(workout) {
  return routineOf(workout).exercises.map(withTarget);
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

/** Último treino concluído a partir de um treino guardado, ou null. */
export function findLastOfRoutine(workouts, routineId) {
  return workouts.findLast((w) => w.endedAt !== null && routineIdOf(w) === routineId) ?? null;
}

/** Segunda-feira às 00:00 (hora local) da semana de `date`. */
export function startOfWeek(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (monday.getDay() + 6) % 7; // getDay(): 0 = domingo
  monday.setDate(monday.getDate() - daysSinceMonday);
  return monday;
}

/** Identifica a semana de `date`: a segunda-feira às 00:00 (hora local), em ms. */
const weekKey = (date) => startOfWeek(date).getTime();

/** Treinos terminados de cada semana: Map de weekKey para o número de treinos. */
function countPerWeek(workouts) {
  const perWeek = new Map();
  for (const w of workouts) {
    if (w.endedAt === null) continue; // o treino a meio ainda não conta
    const key = weekKey(new Date(w.startedAt));
    perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
  }
  return perWeek;
}

/** Treinos terminados na semana (seg–dom) de `now`, para o progresso "x/4". */
export function countThisWeek(workouts, now = new Date()) {
  return countPerWeek(workouts).get(weekKey(now)) ?? 0;
}

/**
 * Número do dia de calendário (hora local). Dias seguidos dão números
 * seguidos, mesmo com mudança de hora: Date.UTC recebe o ano/mês/dia locais
 * e, em UTC, todos os dias têm 24 h. (Dividir por 24 h a diferença entre duas
 * meias-noites locais falha: o 29/03 tem 23 h e o 25/10 tem 25 h.)
 */
function dayNumber(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/**
 * Foguinhos: cada treino terminado soma 1; a contagem perde-se quando passam
 * 3 dias de calendário seguidos sem treinar (2 de descanso podem-se).
 * Calculados sempre a partir dos treinos, nunca guardados.
 *  - Conta a data de início do treino, na hora local (um treino que passa a
 *    meia-noite conta no dia em que começou). Dois no mesmo dia somam 2.
 *  - O treino a meio só conta quando terminar.
 * Devolve { count, daysLeft, deadline }:
 *   count    = foguinhos atuais (0 sem treinos ou depois de se perderem);
 *   daysLeft = dias até ao último dia em que treinar ainda os mantém (0 = hoje);
 *   deadline = esse dia (Date às 00:00 locais). null quando count é 0.
 */
export function computeFlames(workouts, now = new Date()) {
  const maxGap = REST_DAYS_ALLOWED + 1; // de um dia de treino ao seguinte: no máximo 3
  let count = 0;
  let last = null; // início do último treino terminado

  for (const w of workouts) {
    // do mais antigo para o mais recente
    if (w.endedAt === null) continue;
    const start = new Date(w.startedAt);
    if (last && dayNumber(start) - dayNumber(last) > maxGap) count = 0; // tinham-se perdido
    count++;
    last = start;
  }

  const daysLeft = last ? dayNumber(last) + maxGap - dayNumber(now) : -1;
  if (daysLeft < 0) return { count: 0, daysLeft: null, deadline: null };
  const deadline = new Date(last.getFullYear(), last.getMonth(), last.getDate() + maxGap);
  return { count, daysLeft, deadline };
}

/**
 * Treinos terminados agrupados por dia: Map de "AAAA-MM-DD" (data local de
 * início) para a lista dos treinos desse dia, do primeiro para o último.
 */
export function workoutsByDay(workouts) {
  const days = new Map();
  for (const w of workouts) {
    if (w.endedAt === null) continue;
    const key = dateStamp(new Date(w.startedAt));
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(w);
  }
  return days;
}

/**
 * Dias com treino terminado, para a grelha de atividade: Map de
 * "AAAA-MM-DD" para os nomes dos treinos desse dia (ex.: "Upper e Lower").
 */
export function trainedDays(workouts) {
  const days = new Map();
  for (const [key, list] of workoutsByDay(workouts)) days.set(key, list.map(workoutName).join(' e '));
  return days;
}

/** Objetivo de treinos de um mês: WEEKLY_GOAL por cada 7 dias, arredondado (16, 17 ou 18). */
export function monthGoal(year, month) {
  const days = new Date(year, month + 1, 0).getDate(); // dia 0 do mês seguinte = último deste
  return Math.round((days * WEEKLY_GOAL) / 7);
}

/**
 * Resumo de um mês (`month` de 0 a 11, como no Date), só com treinos terminados:
 *  - count / goal: treinos feitos face ao objetivo do mês;
 *  - avgMs: duração média em ms (null se não houver treinos);
 *  - perfectWeeks: semanas (seg–dom) com WEEKLY_GOAL ou mais treinos. Cada
 *    semana conta no mês da sua quinta-feira, onde tem a maioria dos dias,
 *    por isso nunca conta em dois meses. A semana em curso só conta quando
 *    já chegou aos 4.
 */
export function monthSummary(workouts, year, month) {
  const inMonth = workouts.filter((w) => {
    if (w.endedAt === null) return false;
    const start = new Date(w.startedAt);
    return start.getFullYear() === year && start.getMonth() === month;
  });
  const avgMs =
    inMonth.length > 0 ? inMonth.reduce((total, w) => total + durationMs(w), 0) / inMonth.length : null;

  const perWeek = countPerWeek(workouts);
  let perfectWeeks = 0;
  const thursday = new Date(year, month, 1);
  thursday.setDate(1 + ((4 - thursday.getDay() + 7) % 7)); // primeira quinta-feira do mês
  while (thursday.getMonth() === month) {
    if ((perWeek.get(weekKey(thursday)) ?? 0) >= WEEKLY_GOAL) perfectWeeks++;
    thursday.setDate(thursday.getDate() + 7);
  }

  return { count: inMonth.length, goal: monthGoal(year, month), avgMs, perfectWeeks };
}

// A sessão anterior, os recordes e as comparações estão em progress.js.

/** Máximo de séries de um exercício no ecrã de treino (botão "+"). */
export const MAX_SETS = 10;

/**
 * Quantas linhas (séries) mostra um exercício ao abri-lo: as escolhidas com
 * − / + neste treino (`chosen`, ou undefined); senão as do alvo, ou mais se
 * já houver mais séries registadas.
 */
export function rowCount(exercise, recorded, chosen) {
  return chosen ?? Math.max(exercise.sets, recorded?.sets.length ?? 0);
}

/**
 * Valores que aparecem nas linhas de um exercício ao abri-lo.
 *  - Se já foi registado neste treino: os valores registados.
 *  - Senão: os da última sessão (previous).
 *  - Se for a primeira vez: tudo vazio (null).
 * Devolve sempre exatamente `count` linhas { kg, reps } (ver rowCount).
 */
export function initialRows(count, recorded, previous) {
  const rows = [];
  for (let i = 0; i < count; i++) {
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
 * linhas do ecrã, na variante `variant`. Só contam séries com peso
 * preenchido e pelo menos 1 rep. Se nenhuma contar, o exercício sai do
 * treino. Cada exercício aparece no máximo uma vez por treino: mudar de
 * variante substitui o registo.
 */
export function setExerciseSets(workout, exerciseId, variant, rows) {
  const sets = validSets(rows);
  const exercises = workout.exercises.filter((e) => e.id !== exerciseId);
  if (sets.length > 0) exercises.push({ id: exerciseId, variant, sets });

  // Mantém os exercícios pela ordem do treino (os que não estão nele, no fim).
  const order = routineOf(workout).exercises.map((e) => e.id);
  const position = (e) => (order.includes(e.id) ? order.indexOf(e.id) : order.length);
  exercises.sort((a, b) => position(a) - position(b));
  workout.exercises = exercises;
}

/** Das linhas { kg, reps } do ecrã, só as que contam: com peso e pelo menos 1 rep. */
export function validSets(rows) {
  return rows
    .filter((r) => r.kg !== null && r.reps !== null && r.reps > 0)
    .map((r) => ({ kg: r.kg, reps: r.reps }));
}

export function durationMs(workout) {
  const end = workout.endedAt ? new Date(workout.endedAt) : new Date();
  return end - new Date(workout.startedAt);
}

// ---------- Gravação ----------

/**
 * Começa um treino. `routine` é a cópia do que fica planeado (snapshotOf em
 * routines.js): o treino guardado, ou a lista alterada só para esta vez.
 */
export async function createWorkout(routine) {
  const now = new Date().toISOString();
  const workout = {
    id: now,
    routine,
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

/** `abs`: true/false se o treino tinha os abdominais no fim; senão fica null. */
export async function finishWorkout(workout, abs) {
  workout.endedAt = new Date().toISOString();
  workout.abs = routineOf(workout).abs ? abs : null;
  await db.put('workouts', workout);
  await clearActiveState();
}

export async function discardWorkout(workout) {
  await db.remove('workouts', workout.id);
  await clearActiveState();
}

/**
 * Apaga um treino terminado (no Histórico). Ao contrário de discardWorkout,
 * não mexe na posição do treino em curso. Para desfazer: saveWorkout(workout).
 */
export function deleteWorkout(workout) {
  return db.remove('workouts', workout.id);
}

/** Grava vários treinos de uma vez (mesmo id = substitui). */
export function importWorkouts(workouts) {
  return db.putMany('workouts', workouts);
}

// ---------- Estado do treino em curso (store meta) ----------
// Em que exercício ia o treino em curso ('activeExercise') e quantas séries
// tem cada exercício, se mudaram com − / + ('activeSets'), para retomar
// como estava se a app fechar. Fica fora do registo do treino para não
// mexer no modelo: o que foi planeado (routine) não muda.

export async function getActiveIndex(workoutId) {
  const entry = await db.get('meta', 'activeExercise');
  return entry && entry.value.workoutId === workoutId ? entry.value.index : 0;
}

export function setActiveIndex(workoutId, index) {
  return db.put('meta', { key: 'activeExercise', value: { workoutId, index } });
}

/** Séries escolhidas com − / + neste treino: { exerciseId: n } (vazio se nenhuma). */
export async function getSetCounts(workoutId) {
  const entry = await db.get('meta', 'activeSets');
  return entry && entry.value.workoutId === workoutId ? entry.value.counts : {};
}

export function saveSetCounts(workoutId, counts) {
  return db.put('meta', { key: 'activeSets', value: { workoutId, counts } });
}

async function clearActiveState() {
  await db.remove('meta', 'activeExercise');
  await db.remove('meta', 'activeSets');
}
