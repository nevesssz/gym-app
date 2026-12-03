// Biblioteca de exercícios: grupos musculares, exercícios (com os valores
// por defeito) e as variantes de cada exercício.
//
// exercises.json é a semente. Na primeira vez é copiado para o IndexedDB
// (store meta, chave 'library'); daí em diante conta a biblioteca do
// dispositivo, que se pode alterar na app (ex.: criar uma variante). Quando
// uma versão nova do exercises.json traz ids novos, são acrescentados sem
// mexer no que já lá está.
//
// Variante = o mesmo exercício noutro ginásio ou noutro conjunto de cabos.
// Os pesos não se comparam entre variantes (ver progress.js). A variante
// 'padrao' existe sempre: um exercício sem `variants` só tem essa, e as
// sessões antigas (sem `variant`) são dela.

import * as db from './db.js';
import { DEFAULT_VARIANT } from './progress.js';

const DEFAULT_VARIANT_NAME = 'Padrão';

let library = null; // { muscles: [{ id, name }], exercises: [{ id, name, ..., variants? }] }

// ---------- Carregar ----------

/**
 * Lê a biblioteca guardada e junta-lhe o que houver de novo no
 * exercises.json. Sem rede, usa só a guardada.
 */
export async function loadLibrary() {
  const [entry, seed] = await Promise.all([db.get('meta', 'library'), fetchSeed()]);
  const stored = entry?.value ?? null;

  if (!stored && !seed) {
    throw new Error('não foi possível ler a biblioteca de exercícios (exercises.json).');
  }
  if (!seed) {
    library = stored;
    return library;
  }

  // Na primeira vez, junta a semente a uma biblioteca vazia (o mesmo caminho
  // que nas seguintes). O que está no dispositivo ganha sempre à semente.
  const base = stored ?? { muscles: [], exercises: [] };
  const merged = mergeLibrary(base, seed);
  if (!stored || JSON.stringify(merged) !== JSON.stringify(stored)) await saveLibrary(merged);
  library = merged;
  return library;
}

async function fetchSeed() {
  try {
    // 'no-cache' = o browser confirma sempre com o servidor se há versão nova.
    const response = await fetch('exercises.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn('exercises.json:', error);
    return null;
  }
}

function saveLibrary(value) {
  return db.put('meta', { key: 'library', value });
}

export function getLibrary() {
  return library;
}

// ---------- Juntar bibliotecas ----------

/**
 * Junta a biblioteca `incoming` à `base`, sem apagar nada. Função pura.
 *  - ids que só existem em `incoming` são acrescentados no fim;
 *  - ids que existem nas duas: com `incomingWins` os campos de `incoming`
 *    substituem os da `base` (importar uma cópia de segurança); sem ele
 *    fica o que está na `base` e só se acrescentam campos novos (a semente:
 *    o que foi mudado na app ganha);
 *  - as variantes de cada exercício juntam-se com a mesma regra.
 */
export function mergeLibrary(base, incoming, { incomingWins = false } = {}) {
  const mergeFields = (b, i) => {
    if (incomingWins) return { ...b, ...i };
    // Mantém a ordem dos campos da base (assim, sem nada de novo, o
    // resultado fica igual à base e não é preciso gravar).
    const merged = { ...b };
    for (const [key, value] of Object.entries(i)) if (!(key in merged)) merged[key] = value;
    return merged;
  };

  const mergeExercise = (b, i) => {
    const merged = mergeFields(b, i);
    const variants = mergeById(b.variants ?? [], i.variants ?? [], mergeFields);
    if (variants.length > 0) merged.variants = withDefaultVariant(variants);
    else delete merged.variants;
    return merged;
  };

  return {
    muscles: mergeById(base.muscles ?? [], incoming.muscles ?? [], mergeFields),
    exercises: mergeById(base.exercises ?? [], incoming.exercises ?? [], mergeExercise).map((e) =>
      e.variants ? { ...e, variants: withDefaultVariant(e.variants) } : e,
    ),
  };
}

/** Junta duas listas de objetos com `id`: os da base pela ordem, os novos no fim. */
function mergeById(baseList, incomingList, mergeItem) {
  const result = baseList.map((item) => structuredClone(item));
  for (const item of incomingList) {
    const i = result.findIndex((x) => x.id === item.id);
    if (i === -1) result.push(structuredClone(item));
    else result[i] = mergeItem(result[i], item);
  }
  return result;
}

/** Garante que a variante padrão está na lista (em primeiro, se faltar). */
function withDefaultVariant(variants) {
  if (variants.some((v) => v.id === DEFAULT_VARIANT)) return variants;
  return [{ id: DEFAULT_VARIANT, name: DEFAULT_VARIANT_NAME }, ...variants];
}

/** Importar uma cópia de segurança: a biblioteca do ficheiro junta-se à do dispositivo. */
export async function importLibrary(incoming) {
  const merged = mergeLibrary(library, incoming, { incomingWins: true });
  await saveLibrary(merged);
  library = merged;
}

// ---------- Consultas ----------

/** Exercício da biblioteca a partir do id, ou null. */
export function libraryExercise(id) {
  return library.exercises.find((e) => e.id === id) ?? null;
}

/** Nome de um exercício (o próprio id, se não estiver na biblioteca). */
export function exerciseName(id) {
  return libraryExercise(id)?.name ?? id;
}

/** Grupos musculares, pela ordem da biblioteca: [{ id, name }]. */
export function getMuscles() {
  return library.muscles;
}

/**
 * Exercícios que se podem pôr num treino, pela ordem da biblioteca. Os
 * itens "feito / não feito" (os abdominais) ficam de fora: num treino são
 * um interruptor à parte.
 */
export function trainableExercises() {
  return library.exercises.filter((e) => e.type !== 'done');
}

/** Campos do alvo de um exercício num treino. */
export const TARGET_KEYS = ['sets', 'repMin', 'repMax'];

/**
 * Exercício com o alvo de um treino, pronto para os ecrãs:
 * { id, name, muscle, step, sets, repMin, repMax }.
 * `entry` é { id, sets?, repMin?, repMax? }: o que faltar vem da biblioteca.
 * Sem a lista de variantes, que se lê sempre com variantsOf (podem ser
 * criadas a meio de um treino). Um exercício que não esteja na biblioteca
 * aparece com o id como nome.
 */
export function withTarget(entry) {
  const exercise = libraryExercise(entry.id) ?? { id: entry.id, name: entry.id, step: 1, sets: 1, repMin: 1, repMax: 1 };
  const { variants, ...fields } = exercise;
  for (const key of TARGET_KEYS) if (entry[key] !== undefined) fields[key] = entry[key];
  return fields;
}

/**
 * Variantes de um exercício: [{ id, name, step? }]. Um exercício sem
 * variantes (ou fora da biblioteca) tem só a padrão.
 */
export function variantsOf(exerciseId) {
  const variants = libraryExercise(exerciseId)?.variants;
  return variants?.length > 0 ? variants : [{ id: DEFAULT_VARIANT, name: DEFAULT_VARIANT_NAME }];
}

/** true se o exercício tiver mais variantes além da padrão (é quando aparece o seletor). */
export function hasVariants(exerciseId) {
  return variantsOf(exerciseId).length > 1;
}

/** Nome de uma variante (o próprio id, se não estiver na biblioteca). */
export function variantName(exerciseId, variantId) {
  return variantsOf(exerciseId).find((v) => v.id === variantId)?.name ?? variantId;
}

/**
 * Incremento de peso (kg) do − / +: o da variante, se tiver um próprio
 * (máquinas diferentes podem ter pesos diferentes), senão o do exercício.
 */
export function stepFor(exercise, variantId) {
  return variantsOf(exercise.id).find((v) => v.id === variantId)?.step ?? exercise.step;
}

// ---------- Alterar ----------

/**
 * Cria uma variante nova num exercício e grava a biblioteca.
 * `step` só fica guardado se for diferente do do exercício.
 * Num exercício que ainda não tinha variantes, cria também a padrão (as
 * sessões que já existem são dela). Devolve a variante criada.
 */
export async function addVariant(exerciseId, { name, step }) {
  const exercise = libraryExercise(exerciseId);
  if (!exercise) throw new Error(`O exercício "${exerciseId}" não está na biblioteca.`);

  const variants = withDefaultVariant(structuredClone(exercise.variants ?? []));
  const variant = { id: uniqueId(slugify(name, 'variante'), variants), name };
  if (step !== undefined && step !== exercise.step) variant.step = step;
  variants.push(variant);

  const next = {
    ...library,
    exercises: library.exercises.map((e) => (e.id === exerciseId ? { ...e, variants } : e)),
  };
  await saveLibrary(next); // só muda a biblioteca em memória depois de gravar
  library = next;
  return variant;
}

/**
 * Cria um exercício na biblioteca e grava-a. O id vem do nome e nunca muda
 * (os treinos referem o exercício por ele). Devolve o exercício criado.
 */
export async function addExercise({ name, muscle, step, sets, repMin, repMax }) {
  const exercise = { id: uniqueId(slugify(name, 'exercicio'), library.exercises), name, muscle, step, sets, repMin, repMax };
  const next = { ...library, exercises: [...library.exercises, exercise] };
  await saveLibrary(next);
  library = next;
  return exercise;
}

/** "Ginásio Norte" -> "ginasio-norte" (sem acentos, só letras, números e hífenes). */
function slugify(name, fallback) {
  const slug = normalizeText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

/** Texto sem acentos e em minúsculas, para comparar e pesquisar ("Bíceps" -> "biceps"). */
export function normalizeText(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // tira os acentos
    .toLowerCase();
}

/** O id, ou id-2, id-3, … se já existir na lista. */
function uniqueId(id, list) {
  let candidate = id;
  for (let n = 2; list.some((item) => item.id === candidate); n++) candidate = `${id}-${n}`;
  return candidate;
}
