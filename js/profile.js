// Perfil: nome, altura, data de nascimento e pesagens (o peso com a data).
//
// Fica só no IndexedDB do dispositivo (store meta, chave 'profile') e na
// cópia de segurança. NUNCA pôr dados pessoais no código, em ficheiros do
// repositório nem em valores por defeito: o perfil vazio é tudo null / [].
//
// { name, heightCm, birthDate: "AAAA-MM-DD", weights: [{ date: "AAAA-MM-DD", kg }] }
//  - weights: por ordem de data (a mais antiga primeiro), no máximo uma por dia.
//  - A idade não se guarda: calcula-se da data de nascimento (ageOn).

import * as db from './db.js';

const KEY = 'profile';

/** Limites dos valores do perfil (formulário e importação). */
export const LIMITS = {
  nameLength: 60,
  heightMin: 50,
  heightMax: 250,
  kgMax: 400,
};

/** Perfil vazio, sem nenhum valor pessoal. */
export function emptyProfile() {
  return { name: null, heightCm: null, birthDate: null, weights: [] };
}

export async function getProfile() {
  const entry = await db.get('meta', KEY);
  return entry ? { ...emptyProfile(), ...entry.value } : emptyProfile();
}

function saveProfile(profile) {
  return db.put('meta', { key: KEY, value: profile });
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// ---------- Alterar ----------

/** Grava o nome, a altura e a data de nascimento (null = vazio). As pesagens ficam. */
export async function saveProfileData({ name, heightCm, birthDate }) {
  const profile = await getProfile();
  await saveProfile({ ...profile, name, heightCm, birthDate });
}

/** Regista uma pesagem { date, kg }. Uma por dia: a mesma data substitui a que lá estava. */
export async function addWeight({ date, kg }) {
  const profile = await getProfile();
  profile.weights = [...profile.weights.filter((w) => w.date !== date), { date, kg }].sort(byDate);
  await saveProfile(profile);
}

/** Apaga a pesagem de `date`. Devolve-a (para o "Desfazer": addWeight), ou null. */
export async function removeWeight(date) {
  const profile = await getProfile();
  const removed = profile.weights.find((w) => w.date === date) ?? null;
  if (!removed) return null;
  profile.weights = profile.weights.filter((w) => w.date !== date);
  await saveProfile(profile);
  return removed;
}

/**
 * Importar uma cópia de segurança, com a regra das outras partes: nada se
 * apaga. Os campos do ficheiro com valor ganham (um null no ficheiro não
 * apaga o do dispositivo); as pesagens juntam-se e, na mesma data, ganha o ficheiro.
 */
export async function importProfile(incoming) {
  await saveProfile(mergeProfile(await getProfile(), incoming));
}

export function mergeProfile(base, incoming) {
  const merged = { ...base };
  for (const key of ['name', 'heightCm', 'birthDate']) {
    if (incoming[key] !== null && incoming[key] !== undefined) merged[key] = incoming[key];
  }
  const weights = new Map(base.weights.map((w) => [w.date, w]));
  for (const w of incoming.weights) weights.set(w.date, w);
  merged.weights = [...weights.values()].sort(byDate);
  return merged;
}

// ---------- Consultas (funções puras) ----------

/** Pesagem mais recente { date, kg }, ou null. */
export function currentWeight(profile) {
  return profile.weights.at(-1) ?? null;
}

/** "AAAA-MM-DD" -> Date às 00:00 locais (não UTC, que noutro fuso mudava o dia). */
export function dayToDate(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** true se `text` for uma data "AAAA-MM-DD" que existe (ex.: não 2026-02-30). */
export function isDay(text) {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  const date = dayToDate(text);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/**
 * Idade em anos completos no dia `today`, a partir de "AAAA-MM-DD"; null
 * sem data. Quem nasceu a 29/02 faz anos a 1/03 nos anos comuns.
 */
export function ageOn(birthDate, today = new Date()) {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  const month = today.getMonth() + 1;
  let age = today.getFullYear() - y;
  if (month < m || (month === m && today.getDate() < d)) age--; // ainda não fez anos este ano
  return age;
}
