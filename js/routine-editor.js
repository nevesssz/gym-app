// Criar e editar um treino guardado: nome, exercícios (pela ordem, cada um
// com as séries e as reps), abdominais no fim, e apagar.
//
// Trabalha sobre uma cópia do treino; só grava com "Guardar". O seletor de
// exercícios é outro ecrã (exercise-picker.js): este ecrã fica escondido,
// com o estado intacto, enquanto se escolhem os exercícios.

import { getRoutines, saveRoutine, deleteRoutine, compactEntry, newRoutineId } from './routines.js';
import { libraryExercise, withTarget, exerciseName, normalizeText } from './library.js';
import { editableListHtml, applyListAction, readTarget } from './exercise-list.js';
import { escapeHtml } from './format.js';
import { askForm, tell } from './dialog.js';

const section = document.getElementById('editor');

// Estado do ecrã: { routine (cópia), isNew, callbacks }
let state = null;

/**
 * Abre o editor. `routine`: o treino a editar, ou null para criar um novo.
 * `onSaved(routine)`: depois de gravar. `onCancel()`: sair sem gravar.
 * `onDeleted({ routine, index })`: depois de apagar (quem chama mostra o "Desfazer").
 * `pick(excludedIds)`: abre o seletor; devolve os ids escolhidos, ou null.
 */
export function renderEditor(routine, { onSaved, onCancel, onDeleted, pick }) {
  state = {
    routine: routine ? structuredClone(routine) : { id: newRoutineId(), name: '', abs: false, exercises: [] },
    isNew: !routine,
    onSaved,
    onCancel,
    onDeleted,
    pick,
  };

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">${state.isNew ? 'Novo treino' : 'Editar treino'}</h1>
    </header>
    <label class="field">
      <span class="caption">Nome</span>
      <input class="text-input" id="editor-name" maxlength="40" autocomplete="off"
             enterkeyhint="done" placeholder="Ex.: Push" value="${escapeHtml(state.routine.name)}">
    </label>
    <section class="card">
      <div class="card-head">
        <h2 class="ex-title">Exercícios</h2>
        <span class="caption tabular" id="editor-count"></span>
      </div>
      <p class="caption">Toca nas séries × reps para as mudar neste treino.</p>
      <ol class="routine-list" id="editor-list"></ol>
      <button class="btn" id="editor-add">+ Adicionar exercícios</button>
    </section>
    <section class="card">
      <h2 class="ex-title">${escapeHtml(exerciseName('abs'))} no fim</h2>
      <p class="caption">Opcional: no fim do treino pergunta se os fizeste.</p>
      <div class="segmented" id="editor-abs">
        <button class="segment" data-abs="false">Não</button>
        <button class="segment" data-abs="true">Sim</button>
      </div>
    </section>
    <p class="form-error" id="editor-error" role="alert"></p>
    ${state.isNew ? '' : '<button class="btn" id="editor-delete">Apagar treino</button>'}
    <nav class="bottom-bar edit-bar">
      <button class="btn" id="editor-cancel">Cancelar</button>
      <button class="btn btn-primary" id="editor-save">Guardar</button>
    </nav>
  `;

  renderList();
  renderAbs();

  const nameInput = section.querySelector('#editor-name');
  nameInput.addEventListener('input', clearError);
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') nameInput.blur(); // "OK" no teclado fecha o teclado
  });

  section.querySelector('#editor-list').addEventListener('click', onListClick);
  section.querySelector('#editor-add').addEventListener('click', addExercises);
  section.querySelector('#editor-abs').addEventListener('click', (event) => {
    const button = event.target.closest('.segment');
    if (!button) return;
    state.routine.abs = button.dataset.abs === 'true';
    renderAbs();
  });
  section.querySelector('#editor-delete')?.addEventListener('click', remove);
  section.querySelector('#editor-cancel').addEventListener('click', () => state.onCancel());
  section.querySelector('#editor-save').addEventListener('click', save);
}

function renderList() {
  clearError(); // a lista mudou: o erro que estava à vista pode já não valer
  const exercises = state.routine.exercises.map(withTarget);
  section.querySelector('#editor-list').innerHTML = editableListHtml(exercises, { editTarget: true });
  const n = exercises.length;
  section.querySelector('#editor-count').textContent = n === 1 ? '1 exercício' : `${n} exercícios`;
}

function renderAbs() {
  for (const button of section.querySelectorAll('#editor-abs .segment')) {
    button.setAttribute('aria-pressed', String(button.dataset.abs === String(state.routine.abs)));
  }
}

async function onListClick(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const index = Number(button.dataset.index);

  if (button.dataset.action === 'target') {
    await editTarget(index);
    return;
  }
  if (applyListAction(state.routine.exercises, button.dataset.action, index)) renderList();
}

/** Séries e reps de um exercício neste treino (diálogo). */
async function editTarget(index) {
  const entry = state.routine.exercises[index];
  const current = withTarget(entry);
  const defaults = libraryExercise(entry.id);

  const values = await askForm(
    current.name,
    [
      { name: 'sets', label: 'Séries', value: String(current.sets), inputmode: 'numeric' },
      { name: 'repMin', label: 'Reps mínimas', value: String(current.repMin), inputmode: 'numeric' },
      { name: 'repMax', label: 'Reps máximas', value: String(current.repMax), inputmode: 'numeric' },
    ],
    {
      detail: defaults ? `Por defeito: ${defaults.sets} × ${defaults.repMin}–${defaults.repMax}.` : '',
      confirmLabel: 'Guardar',
      validate: (v) => readTarget(v).error ?? '',
    },
  );
  if (!values) return;

  // Só fica guardado o que for diferente da biblioteca (compactEntry).
  state.routine.exercises[index] = compactEntry(entry.id, readTarget(values).target);
  renderList();
}

async function addExercises() {
  const excluded = state.routine.exercises.map((e) => e.id);
  const ids = await state.pick(excluded);
  if (!ids || ids.length === 0) return;
  state.routine.exercises.push(...ids.map((id) => ({ id })));
  renderList();
  section.querySelector('#editor-add').scrollIntoView({ block: 'center' });
}

function clearError() {
  section.querySelector('#editor-error').textContent = '';
}

/** Mensagem de erro, ou '' se o treino estiver pronto a gravar. */
function problem(routine) {
  if (routine.name === '') return 'Dá um nome ao treino.';
  const name = normalizeText(routine.name);
  if (getRoutines().some((r) => r.id !== routine.id && normalizeText(r.name) === name)) {
    return 'Já tens um treino com esse nome.';
  }
  if (routine.exercises.length === 0) return 'Junta pelo menos um exercício.';
  return '';
}

async function save() {
  const routine = { ...state.routine, name: section.querySelector('#editor-name').value.trim() };
  const error = problem(routine);
  section.querySelector('#editor-error').textContent = error;
  if (error) {
    section.querySelector('#editor-error').scrollIntoView({ block: 'center' });
    return;
  }

  const button = section.querySelector('#editor-save');
  button.disabled = true;
  try {
    await saveRoutine(routine);
  } catch (err) {
    console.error(err);
    button.disabled = false;
    tell('Não foi possível gravar', err.message);
    return;
  }
  state.onSaved(routine);
}

/** Apaga logo, sem pedir confirmação: o "Desfazer" (em app.js) repõe-no. */
async function remove(event) {
  const button = event.currentTarget; // depois de um await, currentTarget já é null
  button.disabled = true;
  let deleted;
  try {
    deleted = await deleteRoutine(state.routine.id);
  } catch (err) {
    console.error(err);
    button.disabled = false;
    tell('Não foi possível apagar', err.message);
    return;
  }
  if (deleted) state.onDeleted(deleted);
}
