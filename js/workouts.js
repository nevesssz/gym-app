// Regras dos treinos, sem nada de interface (não toca no DOM).
// Tudo o que precisa de dados guardados passa por aqui.

import * as db from './db.js';
import { dateStamp } from './format.js';

export const TYPE_LABELS = { upper: 'Upper', lower: 'Lower' };

/** Objetivo semanal de treinos (ver CLAUDE.md: 4 por semana). */
export const WEEKLY_GOAL = 4;

/** Mínimo de treinos numa semana para a streak continuar (ver CLAUDE.md). */
export const STREAK_MIN = 3;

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

/** Nome de um exercício a partir do id (o próprio id, se já não estiver no plano). */
export function exerciseName(id) {
  for (const type of Object.keys(TYPE_LABELS)) {
    const exercise = exercisesFor(type).find((e) => e.id === id);
    if (exercise) return exercise.name;
  }
  return id;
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

/** Último treino concluído de um tipo ('upper' ou 'lower'), ou null. */
export function findLastOfType(workouts, type) {
  return workouts.findLast((w) => w.endedAt !== null && w.type === type) ?? null;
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

/** Identifica a semana de `date`: a segunda-feira às 00:00 (hora local), em ms. */
const weekKey = (date) => startOfWeek(date).getTime();

/**
 * Streak semanal: semanas seguidas (seg–dom) com pelo menos STREAK_MIN
 * treinos terminados. Calculada sempre a partir dos treinos, nunca guardada.
 *  - A semana em curso não quebra a streak: só soma quando chegar a 3.
 *  - Semana com WEEKLY_GOAL (4) ou mais treinos = "perfeita".
 *  - Conta a data de início do treino, na hora local.
 * Devolve { weeks, perfect, thisWeek, secured }:
 *  weeks = semanas da streak, perfect = quantas delas foram perfeitas,
 *  thisWeek = treinos terminados esta semana, secured = esta semana já conta.
 */
export function computeStreak(workouts, now = new Date()) {
  // 1. Treinos terminados de cada semana.
  const perWeek = new Map();
  for (const w of workouts) {
    if (w.endedAt === null) continue; // o treino a meio ainda não conta
    const key = weekKey(new Date(w.startedAt));
    perWeek.set(key, (perWeek.get(key) ?? 0) + 1);
  }

  const thisWeek = perWeek.get(weekKey(now)) ?? 0;
  const secured = thisWeek >= STREAK_MIN;

  // 2. Recuar a partir da semana passada enquanto cada semana tiver ≥ 3.
  //    Pára na primeira que não chegue (uma semana sem treinos tem 0).
  let weeks = 0;
  let perfect = 0;
  const monday = startOfWeek(now);
  for (;;) {
    // setDate, e não "menos 7 dias em ms": assim não falha na mudança de hora.
    monday.setDate(monday.getDate() - 7);
    const count = perWeek.get(weekKey(monday)) ?? 0;
    if (count < STREAK_MIN) break;
    weeks++;
    if (count >= WEEKLY_GOAL) perfect++;
  }

  // 3. A semana em curso só entra quando já está garantida.
  if (secured) {
    weeks++;
    if (thisWeek >= WEEKLY_GOAL) perfect++;
  }

  return { weeks, perfect, thisWeek, secured };
}

/**
 * Dias com treino terminado, para a grelha de atividade:
 * Map de "AAAA-MM-DD" (data local de início) para o tipo do treino.
 * Com dois treinos no mesmo dia fica o tipo do último.
 */
export function trainedDays(workouts) {
  const days = new Map();
  for (const w of workouts) {
    if (w.endedAt !== null) days.set(dateStamp(new Date(w.startedAt)), w.type);
  }
  return days;
}

/**
 * Recordes recentes: sessões em que o maior peso de um exercício passou o
 * maior peso de todas as sessões anteriores. A primeira sessão de cada
 * exercício não conta (é o ponto de partida, não um recorde).
 * Devolve os `limit` mais recentes, no máximo um por exercício, do mais
 * recente para o mais antigo: [{ exerciseId, kg, previousKg, date }].
 */
export function recentRecords(workouts, limit = 3) {
  const best = new Map(); // exerciseId -> maior peso até essa sessão
  const records = [];

  for (const w of workouts) {
    if (w.endedAt === null) continue;
    for (const entry of w.exercises) {
      if (entry.sets.length === 0) continue;
      const kg = Math.max(...entry.sets.map((s) => s.kg));
      const previousKg = best.get(entry.id);
      if (previousKg === undefined) {
        best.set(entry.id, kg); // primeira vez: só fica como referência
      } else if (kg > previousKg) {
        records.push({ exerciseId: entry.id, kg, previousKg, date: w.startedAt });
        best.set(entry.id, kg);
      }
    }
  }

  // Do fim para o início, saltando exercícios que já apareceram.
  const recent = [];
  const seen = new Set();
  for (let i = records.length - 1; i >= 0 && recent.length < limit; i--) {
    if (seen.has(records[i].exerciseId)) continue;
    seen.add(records[i].exerciseId);
    recent.push(records[i]);
  }
  return recent;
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
