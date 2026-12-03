// Lista de exercícios que se pode reordenar (↑ ↓) e de onde se pode remover
// (×). Usada no editor de treinos e na pré-visualização ("Alterar lista").
//
// Reordena-se com setas e não a arrastar: no iPhone, o arrastar do HTML
// funciona mal com toque, e um arrastar feito à mão confunde-se com o scroll
// (e dispara-se sem querer com as mãos suadas). Com setas, cada toque move
// uma posição, sem surpresas, e os alvos têm 48 px.

import { escapeHtml, parseNumber } from './format.js';

/**
 * Linhas da lista (<li>), para pôr dentro de um <ol class="routine-list">.
 * `exercises`: [{ id, name, sets, repMin, repMax }] (já com o alvo).
 * `editTarget`: o alvo é um botão (tocar para mudar as séries e as reps).
 * Os botões têm data-action ('up', 'down', 'remove', 'target') e data-index.
 */
export function editableListHtml(exercises, { editTarget = false } = {}) {
  if (exercises.length === 0) return '<li class="secondary">Ainda sem exercícios.</li>';

  return exercises
    .map((e, i) => {
      const name = escapeHtml(e.name);
      const target = `${e.sets} × ${e.repMin}–${e.repMax}`;
      const targetHtml = editTarget
        ? `<button class="routine-target tabular" data-action="target" data-index="${i}"
                   aria-label="Séries e reps de ${name}: ${target}">${target}</button>`
        : `<span class="caption tabular">${target}</span>`;
      return `
        <li class="routine-item">
          <div class="routine-text">
            <span class="routine-name">${name}</span>
            ${targetHtml}
          </div>
          <div class="routine-actions">
            <button class="step" data-action="up" data-index="${i}" aria-label="Subir ${name}"
                    ${i === 0 ? 'disabled' : ''}>↑</button>
            <button class="step" data-action="down" data-index="${i}" aria-label="Descer ${name}"
                    ${i === exercises.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="step" data-action="remove" data-index="${i}" aria-label="Remover ${name}">×</button>
          </div>
        </li>`;
    })
    .join('');
}

/** Aplica ↑ / ↓ / × a `list` (altera-a). Devolve true se mudou alguma coisa. */
export function applyListAction(list, action, index) {
  const swap = (a, b) => ([list[a], list[b]] = [list[b], list[a]]);
  if (action === 'up' && index > 0) {
    swap(index - 1, index);
    return true;
  }
  if (action === 'down' && index < list.length - 1) {
    swap(index, index + 1);
    return true;
  }
  if (action === 'remove') {
    list.splice(index, 1);
    return true;
  }
  return false;
}

/**
 * Lê séries e reps escritas pelo utilizador (texto).
 * Devolve { target: { sets, repMin, repMax } } ou { error: mensagem }.
 */
export function readTarget({ sets, repMin, repMax }) {
  const n = { sets: parseNumber(sets), repMin: parseNumber(repMin), repMax: parseNumber(repMax) };
  if (!Number.isInteger(n.sets) || n.sets < 1 || n.sets > 10) {
    return { error: 'As séries têm de ser um número inteiro de 1 a 10.' };
  }
  if (!Number.isInteger(n.repMin) || n.repMin < 1) {
    return { error: 'As reps mínimas têm de ser um número inteiro maior do que 0.' };
  }
  if (!Number.isInteger(n.repMax) || n.repMax < n.repMin || n.repMax > 100) {
    return { error: 'As reps máximas têm de ser um número inteiro, igual ou maior do que as mínimas.' };
  }
  return { target: n };
}
