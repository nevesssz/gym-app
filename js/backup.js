// Cópia de segurança: exportar os treinos feitos, os treinos guardados, a
// biblioteca de exercícios e o perfil para um ficheiro JSON e importá-los
// de volta.
//
// Formato do ficheiro (versão 4):
// { "app": "gym-tracker", "version": 4, "exportedAt": "...",
//   "library": { "muscles": [ ... ], "exercises": [ ... ] },
//   "routines": [ ... ],
//   "profile": { "name", "heightCm", "birthDate", "weights": [ { "date", "kg" } ] },
//   "workouts": [ ... ] }
//
// Versões anteriores continuam a importar: a 3 não tinha "profile", a 2
// também não tinha "routines" e a 1 (antes das variantes) nem "library".
//
// O ficheiro tem dados pessoais (o perfil): nunca o pôr no repositório.

import { getAllWorkouts } from './workouts.js';
import { getLibrary } from './library.js';
import { getRoutines } from './routines.js';
import { getProfile, isDay, LIMITS } from './profile.js';
import { todayStamp } from './format.js';

const FORMAT_VERSION = 4;

/**
 * Exporta todos os treinos e a biblioteca. Devolve quantos treinos foram
 * exportados, ou null se o utilizador cancelar a partilha.
 */
export async function exportWorkouts() {
  const workouts = await getAllWorkouts();
  const data = {
    app: 'gym-tracker', // identificador interno (nome antigo); não mudar
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    library: getLibrary(),
    routines: getRoutines(),
    profile: await getProfile(),
    workouts, // tal como estão guardados (os antigos ficam sem "variant" e com "type")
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
 * Devolve { workouts, library, routines, profile } (library / routines /
 * profile = null nos ficheiros que não os têm), ou lança um erro com uma
 * mensagem legível.
 */
export async function readBackupFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('O ficheiro não é um JSON válido.');
  }

  // Aceita o formato com envelope ou uma lista simples de treinos.
  const list = Array.isArray(data) ? data : data?.workouts;
  if (!Array.isArray(list)) {
    throw new Error('Não encontrei a lista de treinos no ficheiro.');
  }

  const workouts = list.map((workout, i) => {
    const problem = findProblem(workout);
    if (problem) throw new Error(`Treino n.º ${i + 1}: ${problem}.`);
    return cleanWorkout(workout);
  });

  let library = null;
  if (!Array.isArray(data) && data.library !== undefined) {
    const problem = findLibraryProblem(data.library);
    if (problem) throw new Error(`Biblioteca de exercícios: ${problem}.`);
    library = cleanLibrary(data.library);
  }

  let routines = null;
  if (!Array.isArray(data) && data.routines !== undefined) {
    if (!Array.isArray(data.routines)) throw new Error('A lista de treinos guardados é inválida.');
    routines = data.routines.map((routine, i) => {
      const problem = findRoutineProblem(routine);
      if (problem) throw new Error(`Treino guardado n.º ${i + 1}: ${problem}.`);
      return cleanRoutine(routine);
    });
  }

  let profile = null;
  if (!Array.isArray(data) && data.profile !== undefined) {
    const problem = findProfileProblem(data.profile);
    if (problem) throw new Error(`Perfil: ${problem}.`);
    const cleaned = cleanProfile(data.profile);
    // Um perfil vazio (exportado antes de se preencher) não tem nada para importar.
    const isEmpty = !cleaned.name && cleaned.heightCm === null && !cleaned.birthDate && cleaned.weights.length === 0;
    profile = isEmpty ? null : cleaned;
  }

  return { workouts, library, routines, profile };
}

// ---------- Perfil ----------

/** Verifica o perfil ({ name, heightCm, birthDate, weights }). Devolve o problema, ou null. */
function findProfileProblem(p) {
  if (!p || typeof p !== 'object') return 'não é um objeto';
  if (p.name != null && (typeof p.name !== 'string' || p.name.length > LIMITS.nameLength)) return 'nome inválido';
  if (p.heightCm != null && !(Number.isFinite(p.heightCm) && p.heightCm >= LIMITS.heightMin && p.heightCm <= LIMITS.heightMax)) {
    return 'altura inválida';
  }
  if (p.birthDate != null && !isDay(p.birthDate)) return 'data de nascimento inválida';
  if (p.weights !== undefined) {
    if (!Array.isArray(p.weights)) return 'lista de pesagens inválida';
    for (const w of p.weights) {
      if (!isDay(w?.date) || !(Number.isFinite(w.kg) && w.kg > 0 && w.kg <= LIMITS.kgMax)) return 'pesagem inválida';
    }
  }
  return null;
}

/** Copia só os campos do perfil; os que faltam ficam null (não apagam nada ao importar). */
function cleanProfile(p) {
  return {
    name: p.name || null,
    heightCm: p.heightCm ?? null,
    birthDate: p.birthDate ?? null,
    weights: (p.weights ?? []).map((w) => ({ date: w.date, kg: w.kg })),
  };
}

// ---------- Treinos ----------

const isDate = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const isText = (value) => typeof value === 'string' && value !== '';

/**
 * Verifica se um treino segue o modelo de dados. Devolve o problema, ou null.
 * Os treinos novos têm "routine" (o que foi planeado); os de antes dos
 * treinos guardados têm "type" ('upper' / 'lower').
 */
function findProblem(w) {
  if (!w || typeof w !== 'object') return 'não é um objeto';
  if (!isDate(w.id)) return 'id inválido';
  if (w.routine !== undefined) {
    const problem = findRoutineProblem(w.routine, { withTargets: true });
    if (problem) return `treino planeado: ${problem}`;
  } else if (w.type !== 'upper' && w.type !== 'lower') {
    return 'tipo inválido';
  }
  if (!isDate(w.startedAt)) return 'startedAt inválido';
  if (w.endedAt !== null && !isDate(w.endedAt)) return 'endedAt inválido';
  if (!Array.isArray(w.exercises)) return 'falta a lista de exercícios';
  for (const e of w.exercises) {
    if (!e || typeof e.id !== 'string' || !Array.isArray(e.sets)) return 'exercício inválido';
    // Sem "variant" (treinos de antes das variantes) conta como a padrão.
    if (e.variant !== undefined && !isText(e.variant)) return `variante inválida em "${e.id}"`;
    for (const s of e.sets) {
      const kgOk = s && Number.isFinite(s.kg) && s.kg >= 0;
      const repsOk = s && Number.isInteger(s.reps) && s.reps >= 0;
      if (!kgOk || !repsOk) return `série inválida em "${e.id}"`;
    }
  }
  if (w.abs !== true && w.abs !== false && w.abs !== null) return 'abs inválido';
  return null;
}

/**
 * Copia só os campos do modelo (ignora qualquer campo a mais no ficheiro).
 * "variant" e "type" só são copiados se existirem: um treino antigo fica
 * como estava.
 */
function cleanWorkout(w) {
  return {
    id: w.id,
    ...(w.routine !== undefined ? { routine: cleanRoutine(w.routine) } : { type: w.type }),
    startedAt: w.startedAt,
    endedAt: w.endedAt,
    exercises: w.exercises.map((e) => ({
      id: e.id,
      ...(e.variant !== undefined && { variant: e.variant }),
      sets: e.sets.map((s) => ({ kg: s.kg, reps: s.reps })),
    })),
    abs: w.abs,
  };
}

// ---------- Treinos guardados ----------

const isPositive = (value) => Number.isFinite(value) && value > 0;
const isCount = (value) => Number.isInteger(value) && value > 0;

/**
 * Verifica um treino guardado ({ id, name, abs, exercises: [{ id, sets?,
 * repMin?, repMax? }] }). `withTargets`: o alvo tem de estar todo escrito
 * (o "routine" de um treino feito). Devolve o problema, ou null.
 */
function findRoutineProblem(r, { withTargets = false } = {}) {
  if (!r || typeof r !== 'object') return 'não é um objeto';
  if (!isText(r.id) || !isText(r.name)) return 'id ou nome inválido';
  if (typeof r.abs !== 'boolean') return 'abs inválido';
  if (!Array.isArray(r.exercises)) return 'falta a lista de exercícios';
  for (const e of r.exercises) {
    if (!isText(e?.id)) return 'exercício inválido';
    for (const key of ['sets', 'repMin', 'repMax']) {
      if (withTargets ? !isCount(e[key]) : e[key] !== undefined && !isCount(e[key])) {
        return `alvo inválido em "${e.id}"`;
      }
    }
    if (e.repMin !== undefined && e.repMax !== undefined && e.repMax < e.repMin) {
      return `alvo inválido em "${e.id}"`;
    }
  }
  return null;
}

function cleanRoutine(r) {
  return {
    id: r.id,
    name: r.name,
    abs: r.abs,
    exercises: r.exercises.map((e) => pick(e, ['id', 'sets', 'repMin', 'repMax'])),
  };
}

// ---------- Biblioteca ----------

/** Verifica se a biblioteca segue o modelo (ver exercises.json). Devolve o problema, ou null. */
function findLibraryProblem(lib) {
  if (!lib || typeof lib !== 'object') return 'não é um objeto';
  if (!Array.isArray(lib.muscles) || !Array.isArray(lib.exercises)) {
    return 'faltam os grupos musculares ou os exercícios';
  }
  for (const m of lib.muscles) {
    if (!isText(m?.id) || !isText(m?.name)) return 'grupo muscular inválido';
  }
  for (const e of lib.exercises) {
    if (!isText(e?.id) || !isText(e?.name)) return 'exercício inválido';
    // Os itens "feito / não feito" (os abdominais) não têm peso nem séries.
    if (e.type !== 'done') {
      const ok =
        isPositive(e.step) && isCount(e.sets) && isCount(e.repMin) && isCount(e.repMax) && e.repMax >= e.repMin;
      if (!ok) return `valores inválidos em "${e.id}"`;
    }
    if (e.variants !== undefined) {
      if (!Array.isArray(e.variants)) return `variantes inválidas em "${e.id}"`;
      for (const v of e.variants) {
        if (!isText(v?.id) || !isText(v?.name)) return `variante inválida em "${e.id}"`;
        if (v.step !== undefined && !isPositive(v.step)) return `incremento inválido em "${e.id}"`;
      }
    }
  }
  return null;
}

/** Copia só os campos conhecidos (os que faltam ficam de fora). */
function pick(object, keys) {
  return Object.fromEntries(keys.filter((key) => object[key] !== undefined).map((key) => [key, object[key]]));
}

function cleanLibrary(lib) {
  return {
    muscles: lib.muscles.map((m) => pick(m, ['id', 'name'])),
    exercises: lib.exercises.map((e) => {
      const exercise = pick(e, ['id', 'name', 'muscle', 'type', 'step', 'sets', 'repMin', 'repMax']);
      if (e.variants) exercise.variants = e.variants.map((v) => pick(v, ['id', 'name', 'step']));
      return exercise;
    }),
  };
}
