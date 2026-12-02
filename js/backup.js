// Cópia de segurança: exportar todos os treinos para um ficheiro JSON e
// importá-los de volta.
//
// Formato do ficheiro:
// { "app": "gym-tracker", "version": 1, "exportedAt": "...", "workouts": [ ... ] }

import { getAllWorkouts } from './workouts.js';
import { todayStamp } from './format.js';

const FORMAT_VERSION = 1;

/**
 * Exporta todos os treinos. Devolve quantos foram exportados, ou null se o
 * utilizador cancelar a partilha.
 */
export async function exportWorkouts() {
  const workouts = await getAllWorkouts();
  const data = {
    app: 'gym-tracker', // identificador interno (nome antigo); não mudar
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    workouts,
  };
  const fileName = `delta-${todayStamp()}.json`;
  const file = new File([JSON.stringify(data, null, 2)], fileName, { type: 'application/json' });

  // No telemóvel (ecrã tátil) abre a folha de Partilhar, onde se pode
  // escolher "Guardar em Ficheiros". No PC faz um download normal.
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return workouts.length;
    } catch (error) {
      if (error.name === 'AbortError') return null; // o utilizador cancelou
      // Outro erro (ex.: o browser recusou): tenta o download abaixo.
    }
  }

  download(file);
  return workouts.length;
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Dá tempo ao browser para começar o download antes de libertar o URL.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Lê e valida um ficheiro de cópia de segurança.
 * Devolve a lista de treinos, ou lança um erro com uma mensagem legível.
 */
export async function readBackupFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('O ficheiro não é um JSON válido.');
  }

  // Aceita o formato com envelope ou uma lista simples de treinos.
  const workouts = Array.isArray(data) ? data : data?.workouts;
  if (!Array.isArray(workouts)) {
    throw new Error('Não encontrei a lista de treinos no ficheiro.');
  }

  return workouts.map((workout, i) => {
    const problem = findProblem(workout);
    if (problem) throw new Error(`Treino n.º ${i + 1}: ${problem}.`);
    return cleanWorkout(workout);
  });
}

const isDate = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** Verifica se um treino segue o modelo de dados. Devolve o problema, ou null. */
function findProblem(w) {
  if (!w || typeof w !== 'object') return 'não é um objeto';
  if (!isDate(w.id)) return 'id inválido';
  if (w.type !== 'upper' && w.type !== 'lower') return 'tipo inválido';
  if (!isDate(w.startedAt)) return 'startedAt inválido';
  if (w.endedAt !== null && !isDate(w.endedAt)) return 'endedAt inválido';
  if (!Array.isArray(w.exercises)) return 'falta a lista de exercícios';
  for (const e of w.exercises) {
    if (!e || typeof e.id !== 'string' || !Array.isArray(e.sets)) return 'exercício inválido';
    for (const s of e.sets) {
      const kgOk = s && Number.isFinite(s.kg) && s.kg >= 0;
      const repsOk = s && Number.isInteger(s.reps) && s.reps >= 0;
      if (!kgOk || !repsOk) return `série inválida em "${e.id}"`;
    }
  }
  if (w.abs !== true && w.abs !== false && w.abs !== null) return 'abs inválido';
  return null;
}

/** Copia só os campos do modelo (ignora qualquer campo a mais no ficheiro). */
function cleanWorkout(w) {
  return {
    id: w.id,
    type: w.type,
    startedAt: w.startedAt,
    endedAt: w.endedAt,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      sets: e.sets.map((s) => ({ kg: s.kg, reps: s.reps })),
    })),
    abs: w.abs,
  };
}
