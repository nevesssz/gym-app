// Treinos guardados: o nome, os exercícios pela ordem e o alvo de cada um.
//
// Na interface chamam-se "treinos". No código chamam-se "routines", para não
// se confundirem com os treinos feitos (workouts.js), que são o registo de
// uma sessão.
//
// Ficam no IndexedDB (store meta, chave 'routines'), numa lista pela ordem
// em que aparecem na página de escolha. Na primeira execução criam-se a
// partir do plan.json (o plano inicial: o Upper e o Lower); daí em diante o
// plan.json não volta a ser lido.
//
// Cada treino: { id, name, abs, exercises: [{ id, sets?, repMin?, repMax? }] }
//  - exercises: pela ordem do treino. sets / repMin / repMax só existem se
//    forem diferentes dos da biblioteca (compactEntry).
//  - abs: true = no fim pergunta "Abdominais? Sim / Não".
//  - id: 'upper' e 'lower' nos que vêm do plan.json (são os ids dos treinos
//    feitos antes desta versão, que só tinham "type"); a data de criação
//    (ISO) nos outros, que nunca se repete.

import * as db from './db.js';
import { libraryExercise, withTarget, TARGET_KEYS } from './library.js';

let routines = null;

// ---------- Carregar ----------

/** Lê os treinos guardados; na primeira execução cria-os a partir do plan.json. */
export async function loadRoutines() {
  const entry = await db.get('meta', 'routines');
  if (entry) {
    routines = entry.value;
  } else {
    const seeded = await routinesFromPlan();
    await saveAll(seeded);
    routines = seeded;
  }
  return routines;
}

async function routinesFromPlan() {
  const response = await fetch('plan.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`plan.json: HTTP ${response.status}`);
  const plan = await response.json();

  for (const routine of plan.routines) {
    for (const e of routine.exercises) {
      if (!libraryExercise(e.id)) {
        throw new Error(`o plan.json refere "${e.id}", que não existe na biblioteca (exercises.json).`);
      }
    }
  }
  return plan.routines.map((r) => ({
    id: r.id,
    name: r.name,
    abs: Boolean(r.abs),
    exercises: r.exercises.map((e) => ({ ...e })),
  }));
}

function saveAll(list) {
  return db.put('meta', { key: 'routines', value: list });
}

// ---------- Consultas ----------

/** Todos os treinos guardados, pela ordem da página de escolha. Não alterar: copiar antes. */
export function getRoutines() {
  return routines;
}

export function findRoutine(id) {
  return routines.find((r) => r.id === id) ?? null;
}

/** Entrada de um treino: { id } + sets / repMin / repMax só se forem diferentes da biblioteca. */
export function compactEntry(id, target = {}) {
  const defaults = libraryExercise(id) ?? {};
  const entry = { id };
  for (const key of TARGET_KEYS) {
    if (target[key] !== undefined && target[key] !== defaults[key]) entry[key] = target[key];
  }
  return entry;
}

/**
 * O que fica planeado num treino feito: uma cópia do treino guardado (ou da
 * lista alterada só para esta vez), com o alvo sempre escrito:
 * { id, name, abs, exercises: [{ id, sets, repMin, repMax }] }.
 * Assim, mudar ou apagar o treino guardado depois não altera o passado.
 */
export function snapshotOf(routine, entries = routine.exercises) {
  return {
    id: routine.id,
    name: routine.name,
    abs: routine.abs,
    exercises: entries.map(withTarget).map(({ id, sets, repMin, repMax }) => ({ id, sets, repMin, repMax })),
  };
}

export function newRoutineId() {
  return new Date().toISOString();
}

// ---------- Alterar ----------
// Cada função grava primeiro e só depois muda a lista em memória.

/** Grava um treino: substitui o que tiver o mesmo id (no mesmo lugar) ou acrescenta-o no fim. */
export async function saveRoutine(routine) {
  const exists = routines.some((r) => r.id === routine.id);
  const next = exists ? routines.map((r) => (r.id === routine.id ? routine : r)) : [...routines, routine];
  await saveAll(next);
  routines = next;
}

/**
 * Muda o nº de séries de alguns exercícios de um treino guardado (o resumo
 * no fim do treino: "Atualizar treino"). `changes`: [{ id, sets }].
 * As reps ficam como estavam. Devolve o treino gravado, ou null se já não existir.
 */
export async function updateRoutineSets(routineId, changes) {
  const routine = findRoutine(routineId);
  if (!routine) return null;
  const exercises = routine.exercises.map((entry) => {
    const change = changes.find((c) => c.id === entry.id);
    if (!change) return entry;
    const { repMin, repMax } = withTarget(entry);
    return compactEntry(entry.id, { sets: change.sets, repMin, repMax });
  });
  const updated = { ...routine, exercises };
  await saveRoutine(updated);
  return updated;
}

/** Apaga um treino. Devolve { routine, index } para o "Desfazer" (restoreRoutine). */
export async function deleteRoutine(id) {
  const index = routines.findIndex((r) => r.id === id);
  if (index === -1) return null;
  const routine = routines[index];
  const next = routines.filter((r) => r.id !== id);
  await saveAll(next);
  routines = next;
  return { routine, index };
}

/** Desfazer: repõe um treino apagado no lugar onde estava. */
export async function restoreRoutine({ routine, index }) {
  if (routines.some((r) => r.id === routine.id)) return;
  const next = [...routines];
  next.splice(Math.min(index, next.length), 0, routine);
  await saveAll(next);
  routines = next;
}

/**
 * Importar uma cópia de segurança: os treinos do ficheiro com o mesmo id
 * substituem os do dispositivo; os outros acrescentam-se no fim. Nada é apagado.
 */
export async function importRoutines(list) {
  const next = routines.map((r) => list.find((i) => i.id === r.id) ?? r);
  for (const r of list) if (!next.some((n) => n.id === r.id)) next.push(r);
  await saveAll(next);
  routines = next;
}
