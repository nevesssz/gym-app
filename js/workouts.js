// Regras dos treinos, sem nada de interface (não toca no DOM).
// Tudo o que precisa de dados guardados passa por aqui.

import * as db from './db.js';
import { dateStamp } from './format.js';
import { libraryExercise } from './library.js';

export const TYPE_LABELS = { upper: 'Upper', lower: 'Lower' };

/** Objetivo semanal de treinos (ver CLAUDE.md: 4 por semana). */
export const WEEKLY_GOAL = 4;

/** Mínimo de treinos numa semana para a streak continuar (ver CLAUDE.md). */
export const STREAK_MIN = 3;

// ---------- Plano ----------
// O plan.json só diz que exercícios entram em cada treino, pela ordem:
// { "id": "leg-press" }, com sets / repMin / repMax opcionais para mudar o
// alvo nesse treino. O nome, o incremento e os valores por defeito vêm da
// biblioteca (library.js).

let plan = null;

/** Lê o plan.json (a fonte de verdade do plano de treino). */
export async function loadPlan() {
  // 'no-cache' = o browser confirma sempre com o servidor se há versão nova.
  const response = await fetch('plan.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`plan.json: HTTP ${response.status}`);
  plan = await response.json();
  return plan;
}

/**
 * Confirma que todos os exercícios do plano existem na biblioteca. Corre no
 * arranque, depois de loadPlan() e loadLibrary(), para um erro no plan.json
 * aparecer logo (e não a meio de um treino).
 */
export function checkPlan() {
  const entries = [...plan.upper, ...plan.lower, plan.lowerOptional].filter(Boolean);
  for (const entry of entries) {
    if (!libraryExercise(entry.id)) {
      throw new Error(`o plan.json refere "${entry.id}", que não existe na biblioteca (exercises.json).`);
    }
  }
}

/**
 * Exercício da biblioteca sem a lista de variantes. As variantes leem-se
 * sempre da biblioteca (variantsOf), porque podem ser criadas a meio de um
 * treino e uma cópia guardada aqui ficaria desatualizada.
 */
function exerciseFields(exercise) {
  const { variants, ...fields } = exercise;
  return fields;
}

/** Entrada do plano + exercício da biblioteca: { id, name, step, sets, repMin, repMax, ... }. */
function resolve(entry) {
  return { ...exerciseFields(libraryExercise(entry.id)), ...entry };
}

/** Lista de exercícios de um tipo de treino ('upper' ou 'lower'), pela ordem do plano. */
export function exercisesFor(type) {
  return plan[type].map(resolve);
}

/** Item opcional no fim do treino (os abdominais no lower), ou null. */
export function optionalFor(type) {
  return type === 'lower' && plan.lowerOptional ? resolve(plan.lowerOptional) : null;
}

/**
 * Exercício a partir do id: o do plano (com o alvo do plano) ou, se já não
 * estiver no plano, o da biblioteca. null se não estiver em nenhum.
 */
export function findExercise(id) {
  for (const type of Object.keys(TYPE_LABELS)) {
    const exercise = exercisesFor(type).find((e) => e.id === id);
    if (exercise) return exercise;
  }
  const exercise = libraryExercise(id);
  return exercise ? exerciseFields(exercise) : null;
}

/** Nome de um exercício a partir do id (o próprio id, se não estiver na biblioteca). */
export function exerciseName(id) {
  return findExercise(id)?.name ?? id;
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
  const perWeek = countPerWeek(workouts);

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
 * Dias com treino terminado, para a grelha de atividade e o calendário:
 * Map de "AAAA-MM-DD" para o tipo do treino. Com dois treinos no mesmo dia
 * fica o tipo do último.
 */
export function trainedDays(workouts) {
  const days = new Map();
  for (const [key, list] of workoutsByDay(workouts)) days.set(key, list.at(-1).type);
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
 * linhas do ecrã, na variante `variant`. Só contam séries com peso
 * preenchido e pelo menos 1 rep. Se nenhuma contar, o exercício sai do
 * treino. Cada exercício aparece no máximo uma vez por treino: mudar de
 * variante substitui o registo.
 */
export function setExerciseSets(workout, exerciseId, variant, rows) {
  const sets = validSets(rows);
  const exercises = workout.exercises.filter((e) => e.id !== exerciseId);
  if (sets.length > 0) exercises.push({ id: exerciseId, variant, sets });

  // Mantém os exercícios pela ordem do plano.
  const order = exercisesFor(workout.type).map((e) => e.id);
  exercises.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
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
