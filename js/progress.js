// Cálculos sobre os treinos guardados: sessão anterior, melhor série,
// recordes, comparação entre séries e intervalo de reps.
//
// Só funções puras: recebem dados e devolvem resultados, sem tocar no DOM
// nem na base de dados. Usadas no ecrã de treino, na pré-visualização, na
// página inicial, no Histórico e nas Estatísticas.
//
// `workouts` é sempre a lista do mais antigo para o mais recente, como sai
// de getAllWorkouts().
//
// Variantes: os pesos de variantes diferentes do mesmo exercício (outro
// ginásio, outros cabos) não se comparam. Por isso a sessão anterior, os
// recordes e a evolução são sempre de um par (exercício, variante).

// ---------- Variantes ----------

/** Variante por defeito: a de todos os exercícios sem variantes e das sessões antigas. */
export const DEFAULT_VARIANT = 'padrao';

/**
 * Variante de um exercício registado num treino. Os registos de antes das
 * variantes não têm o campo: contam como a padrão. É esta regra que faz a
 * migração (os treinos guardados nunca são reescritos).
 */
export function variantOf(entry) {
  return entry.variant ?? DEFAULT_VARIANT;
}

/**
 * Variante da sessão mais recente deste exercício (antes da posição
 * `before`), ou a padrão se nunca foi feito. É a que fica escolhida ao
 * abrir o exercício num treino novo.
 */
export function lastUsedVariant(workouts, exerciseId, before = workouts.length) {
  for (let i = before - 1; i >= 0; i--) {
    const entry = workouts[i].exercises.find((e) => e.id === exerciseId && e.sets.length > 0);
    if (entry) return variantOf(entry);
  }
  return DEFAULT_VARIANT;
}

// ---------- Sessão anterior ----------

/**
 * "Previous": as séries da sessão mais recente em que este exercício foi
 * registado nesta variante, antes da posição `before` da lista (por
 * defeito, até ao fim). Devolve { date, sets } ou null se não houver.
 */
export function findPrevious(workouts, exerciseId, variant, before = workouts.length) {
  for (let i = before - 1; i >= 0; i--) {
    const entry = workouts[i].exercises.find((e) => e.id === exerciseId && variantOf(e) === variant);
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

// ---------- Séries ----------

/** Melhor série: maior peso; em empate, mais reps. null se não houver séries. */
export function bestSet(sets) {
  if (sets.length === 0) return null;
  return sets.reduce((best, s) =>
    s.kg > best.kg || (s.kg === best.kg && s.reps > best.reps) ? s : best,
  );
}

/**
 * Compara uma série com a série correspondente da sessão anterior, dizendo
 * o que subiu. Primeiro o peso, depois as reps (a mesma regra da "melhor
 * série"): 24 kg × 6 depois de 22 kg × 8 conta como subida de peso.
 * Devolve 'kg' (mais peso), 'reps' (o mesmo peso, mais reps), 'same',
 * 'down', ou null se não houver série anterior.
 */
export function compareSetDetail(set, previousSet) {
  if (!previousSet) return null;
  if (set.kg !== previousSet.kg) return set.kg > previousSet.kg ? 'kg' : 'down';
  if (set.reps !== previousSet.reps) return set.reps > previousSet.reps ? 'reps' : 'down';
  return 'same';
}

/** Como compareSetDetail, mas só 'up', 'down', 'same' ou null (o Histórico mostra ↑ ↓ =). */
export function compareSet(set, previousSet) {
  const detail = compareSetDetail(set, previousSet);
  return detail === 'kg' || detail === 'reps' ? 'up' : detail;
}

/** Onde ficam as reps face ao intervalo do plano: 'below', 'within' ou 'above'. */
export function repRange(reps, exercise) {
  if (reps < exercise.repMin) return 'below';
  if (reps > exercise.repMax) return 'above';
  return 'within';
}

/**
 * Quantas séries de um treino ficaram abaixo, dentro e acima do intervalo de
 * reps. `getExercise(id)` devolve o exercício do plano (com repMin/repMax);
 * exercícios que já não estejam no plano não entram na conta.
 */
export function repRangeSummary(workout, getExercise) {
  const summary = { below: 0, within: 0, above: 0 };
  for (const entry of workout.exercises) {
    const exercise = getExercise(entry.id);
    if (!exercise?.repMax) continue;
    for (const s of entry.sets) summary[repRange(s.reps, exercise)]++;
  }
  return summary;
}

/** 1RM estimado pela fórmula de Epley: kg × (1 + reps / 30). */
export function estimatedOneRepMax(set) {
  return set.kg * (1 + set.reps / 30);
}

/** Total de séries registadas num treino. */
export function countSets(workout) {
  return workout.exercises.reduce((total, e) => total + e.sets.length, 0);
}

/**
 * Exercícios em que o nº de séries registadas num treino é diferente do
 * alvo de um treino guardado: [{ id, done, planned }], pela ordem do treino
 * guardado. `targets`: os exercícios do treino guardado com o alvo
 * (withTarget). Os exercícios sem séries não contam (saltar um exercício não
 * é querer 0 séries), nem os que não estão no treino guardado.
 */
export function setCountChanges(workout, targets) {
  const changes = [];
  for (const target of targets) {
    const entry = workout.exercises.find((e) => e.id === target.id);
    if (entry && entry.sets.length > 0 && entry.sets.length !== target.sets) {
      changes.push({ id: target.id, done: entry.sets.length, planned: target.sets });
    }
  }
  return changes;
}

// ---------- Evolução de um exercício (Estatísticas) ----------

/**
 * Sessões de um exercício numa variante, em treinos terminados, da mais
 * antiga para a mais recente: [{ workoutId, date, sets, best }], com
 * best = bestSet(sets).
 */
export function exerciseHistory(workouts, exerciseId, variant) {
  const sessions = [];
  for (const w of workouts) {
    if (w.endedAt === null) continue;
    const entry = w.exercises.find((e) => e.id === exerciseId && variantOf(e) === variant);
    if (entry && entry.sets.length > 0) {
      sessions.push({ workoutId: w.id, date: w.startedAt, sets: entry.sets, best: bestSet(entry.sets) });
    }
  }
  return sessions;
}

/** Ids dos exercícios com pelo menos uma série registada em treinos terminados. */
export function exercisesWithHistory(workouts) {
  const ids = new Set();
  for (const w of workouts) {
    if (w.endedAt === null) continue;
    for (const e of w.exercises) if (e.sets.length > 0) ids.add(e.id);
  }
  return ids;
}

/** Variantes de um exercício com pelo menos uma série registada em treinos terminados. */
export function variantsWithHistory(workouts, exerciseId) {
  const variants = new Set();
  for (const w of workouts) {
    if (w.endedAt === null) continue;
    for (const e of w.exercises) {
      if (e.id === exerciseId && e.sets.length > 0) variants.add(variantOf(e));
    }
  }
  return variants;
}

// ---------- Recordes ----------

/**
 * Recordes de peso: treinos em que o maior peso de um exercício, numa
 * variante, passou o maior peso de todas as sessões anteriores dessa
 * variante. A primeira sessão de cada variante não conta (é o ponto de
 * partida, não um recorde). Só contam treinos terminados.
 * Devolve um Map: id do treino -> [{ exerciseId, variant, kg, previousKg }],
 * só com os treinos que bateram algum recorde.
 */
export function recordsByWorkout(workouts) {
  const best = new Map(); // (exercício, variante) -> maior peso até essa sessão
  const byWorkout = new Map();

  for (const w of workouts) {
    if (w.endedAt === null) continue;
    for (const entry of w.exercises) {
      const top = bestSet(entry.sets);
      if (!top) continue;
      const variant = variantOf(entry);
      const key = JSON.stringify([entry.id, variant]); // chave única para o par
      const previousKg = best.get(key);
      if (previousKg === undefined) {
        best.set(key, top.kg); // primeira vez: só fica como referência
      } else if (top.kg > previousKg) {
        if (!byWorkout.has(w.id)) byWorkout.set(w.id, []);
        byWorkout.get(w.id).push({ exerciseId: entry.id, variant, kg: top.kg, previousKg });
        best.set(key, top.kg);
      }
    }
  }
  return byWorkout;
}

/**
 * Os `limit` recordes mais recentes, no máximo um por exercício (de
 * qualquer variante), do mais recente para o mais antigo:
 * [{ exerciseId, variant, kg, previousKg, date }].
 */
export function recentRecords(workouts, limit = 3) {
  const byWorkout = recordsByWorkout(workouts);
  const recent = [];
  const seen = new Set();

  for (let i = workouts.length - 1; i >= 0 && recent.length < limit; i--) {
    for (const record of byWorkout.get(workouts[i].id) ?? []) {
      if (recent.length >= limit || seen.has(record.exerciseId)) continue;
      seen.add(record.exerciseId);
      recent.push({ ...record, date: workouts[i].startedAt });
    }
  }
  return recent;
}
