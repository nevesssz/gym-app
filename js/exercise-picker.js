// Seletor de exercícios da biblioteca, para os pôr num treino (no editor ou
// na pré-visualização). Lista com scroll, agrupada por grupo muscular, com
// pesquisa no topo e "Criar exercício" no fim. Escolhem-se vários de uma
// vez; entram no treino pela ordem em que foram tocados.

import { getLibrary, getMuscles, trainableExercises, addExercise, normalizeText } from './library.js';
import { readTarget } from './exercise-list.js';
import { escapeHtml, parseNumber, roundKg } from './format.js';
import { tell } from './dialog.js';

const section = document.getElementById('picker');

// Valores por defeito de um exercício criado aqui.
const NEW_EXERCISE = { step: '2,5', sets: '2', repMin: '6', repMax: '8' };

// Estado do ecrã: { excluded: Set, selected: [ids], query, matches, onDone, onCancel }
let state = null;

/**
 * Abre o seletor. `excluded`: ids que já estão no treino (aparecem, mas não
 * se escolhem). `onDone(ids)`: os escolhidos, pela ordem. `onCancel()`.
 */
export function renderPicker({ excluded, onDone, onCancel }) {
  state = { excluded: new Set(excluded), selected: [], query: '', matches: 0, onDone, onCancel };
  renderBrowse();
}

// ---------- Escolher ----------

function renderBrowse() {
  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Adicionar exercícios</h1>
    </header>
    <div class="picker-search">
      <input type="search" class="text-input" id="picker-query" autocomplete="off"
             enterkeyhint="search" placeholder="Pesquisar exercício ou grupo" aria-label="Pesquisar">
    </div>
    <div class="pick-groups" id="picker-list"></div>
    <button class="btn" id="picker-create">+ Criar exercício</button>
    <nav class="bottom-bar edit-bar">
      <button class="btn" id="picker-cancel">Cancelar</button>
      <button class="btn btn-primary" id="picker-done"></button>
    </nav>
  `;

  const input = section.querySelector('#picker-query');
  input.value = state.query;
  input.addEventListener('input', () => {
    state.query = input.value;
    renderList();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') input.blur(); // "Pesquisar" no teclado fecha o teclado
  });

  section.querySelector('#picker-list').addEventListener('click', onPick);
  section.querySelector('#picker-create').addEventListener('click', renderCreate);
  section.querySelector('#picker-cancel').addEventListener('click', () => state.onCancel());
  section.querySelector('#picker-done').addEventListener('click', () => state.onDone([...state.selected]));

  renderList();
  renderDone();
}

/** Grupos com os exercícios que correspondem à pesquisa (pesquisa no nome ou no grupo). */
function filteredGroups() {
  const query = normalizeText(state.query.trim());
  const exercises = trainableExercises();
  const muscles = getMuscles();
  const known = new Set(muscles.map((m) => m.id));

  const groups = [
    ...muscles.map((m) => ({ name: m.name, items: exercises.filter((e) => e.muscle === m.id) })),
    { name: 'Outros', items: exercises.filter((e) => !known.has(e.muscle)) },
  ];
  return groups
    .map((g) => ({
      name: g.name,
      items:
        query === '' || normalizeText(g.name).includes(query)
          ? g.items
          : g.items.filter((e) => normalizeText(e.name).includes(query)),
    }))
    .filter((g) => g.items.length > 0);
}

function renderList() {
  const groups = filteredGroups();
  state.matches = groups.reduce((n, g) => n + g.items.length, 0);

  section.querySelector('#picker-list').innerHTML =
    groups.length > 0
      ? groups
          .map(
            (g) => `
              <section class="pick-group">
                <h2 class="caption">${escapeHtml(g.name)}</h2>
                <div class="pick-list">${g.items.map(itemHtml).join('')}</div>
              </section>`,
          )
          .join('')
      : `<p class="secondary">Nenhum exercício com “${escapeHtml(state.query.trim())}”.</p>`;
}

function itemHtml(exercise) {
  const name = escapeHtml(exercise.name);
  if (state.excluded.has(exercise.id)) {
    return `
      <button class="pick-item" disabled>
        <span>${name}</span>
        <span class="caption">No treino</span>
      </button>`;
  }
  return `
    <button class="pick-item" data-id="${escapeHtml(exercise.id)}"
            aria-pressed="${state.selected.includes(exercise.id)}">
      <span>${name}</span>
      <span class="pick-check" aria-hidden="true">✓</span>
    </button>`;
}

function onPick(event) {
  const button = event.target.closest('.pick-item[data-id]');
  if (!button) return;
  const id = button.dataset.id;
  const i = state.selected.indexOf(id);
  if (i === -1) state.selected.push(id);
  else state.selected.splice(i, 1);
  // Muda só este botão: a lista não é redesenhada e o scroll fica onde está.
  button.setAttribute('aria-pressed', String(i === -1));
  renderDone();
}

function renderDone() {
  const n = state.selected.length;
  const button = section.querySelector('#picker-done');
  button.textContent = n > 0 ? `Adicionar (${n})` : 'Adicionar';
  button.disabled = n === 0;
}

// ---------- Criar exercício ----------
// Fica na biblioteca (no dispositivo) e já escolhido.

function renderCreate() {
  // Sem resultados, o nome começa com o que se pesquisou.
  const name = state.matches === 0 ? state.query.trim() : '';
  const options = getMuscles()
    .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`)
    .join('');

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Criar exercício</h1>
      <p class="caption">Fica na biblioteca e pode entrar em qualquer treino.</p>
    </header>
    <label class="field">
      <span class="caption">Nome</span>
      <input class="text-input" id="new-name" maxlength="40" autocomplete="off" enterkeyhint="done"
             value="${escapeHtml(name)}">
    </label>
    <label class="field">
      <span class="caption">Grupo muscular</span>
      <span class="select-wrap">
        <select class="select" id="new-muscle">
          <option value="" disabled selected>Escolher…</option>
          ${options}
        </select>
      </span>
    </label>
    <label class="field">
      <span class="caption">Incremento de peso (kg)</span>
      <input class="text-input" id="new-step" inputmode="decimal" autocomplete="off" enterkeyhint="done"
             value="${NEW_EXERCISE.step}">
    </label>
    <div class="form-row">
      <label class="field">
        <span class="caption">Séries</span>
        <input class="text-input" id="new-sets" inputmode="numeric" autocomplete="off" enterkeyhint="done"
               value="${NEW_EXERCISE.sets}">
      </label>
      <label class="field">
        <span class="caption">Reps mín.</span>
        <input class="text-input" id="new-rep-min" inputmode="numeric" autocomplete="off" enterkeyhint="done"
               value="${NEW_EXERCISE.repMin}">
      </label>
      <label class="field">
        <span class="caption">Reps máx.</span>
        <input class="text-input" id="new-rep-max" inputmode="numeric" autocomplete="off" enterkeyhint="done"
               value="${NEW_EXERCISE.repMax}">
      </label>
    </div>
    <p class="caption">Séries e reps por defeito: cada treino pode mudá-las.</p>
    <p class="form-error" id="new-error" role="alert"></p>
    <nav class="bottom-bar edit-bar">
      <button class="btn" id="new-cancel">Cancelar</button>
      <button class="btn btn-primary" id="new-save">Criar</button>
    </nav>
  `;
  window.scrollTo(0, 0);

  section.addEventListener('keydown', closeKeyboardOnEnter);
  // Ao mexer num campo, o erro que estava à vista pode já não valer.
  section.addEventListener('input', clearCreateError);
  section.addEventListener('change', clearCreateError);
  section.querySelector('#new-cancel').addEventListener('click', backToBrowse);
  section.querySelector('#new-save').addEventListener('click', create);
}

function closeKeyboardOnEnter(event) {
  if (event.key === 'Enter' && event.target.classList.contains('text-input')) event.target.blur();
}

function clearCreateError() {
  const error = section.querySelector('#new-error');
  if (error) error.textContent = '';
}

function backToBrowse() {
  section.removeEventListener('keydown', closeKeyboardOnEnter);
  section.removeEventListener('input', clearCreateError);
  section.removeEventListener('change', clearCreateError);
  renderBrowse();
}

/** Lê o formulário. Devolve { exercise } ou { error }. */
function readForm() {
  const value = (id) => section.querySelector(id).value.trim();
  const name = value('#new-name');
  if (name === '') return { error: 'Dá um nome ao exercício.' };
  const normalized = normalizeText(name);
  if (getLibrary().exercises.some((e) => normalizeText(e.name) === normalized)) {
    return { error: 'Já existe um exercício com esse nome.' };
  }

  const muscle = section.querySelector('#new-muscle').value;
  if (!muscle) return { error: 'Escolhe o grupo muscular.' };

  const step = parseNumber(value('#new-step'));
  if (step === null || step <= 0 || step > 50) {
    return { error: 'O incremento tem de ser um número maior do que 0 (ex.: 2,5).' };
  }

  const { target, error } = readTarget({
    sets: value('#new-sets'),
    repMin: value('#new-rep-min'),
    repMax: value('#new-rep-max'),
  });
  if (error) return { error };

  return { exercise: { name, muscle, step: roundKg(step), ...target } };
}

async function create(event) {
  const { exercise, error } = readForm();
  section.querySelector('#new-error').textContent = error ?? '';
  if (error) {
    section.querySelector('#new-error').scrollIntoView({ block: 'center' });
    return;
  }

  const button = event.currentTarget;
  button.disabled = true;
  let created;
  try {
    created = await addExercise(exercise);
  } catch (err) {
    console.error(err);
    button.disabled = false;
    tell('Não foi possível criar o exercício', err.message);
    return;
  }

  // Volta à lista, sem pesquisa, com o exercício novo escolhido e à vista.
  state.selected.push(created.id);
  state.query = '';
  backToBrowse();
  section.querySelector(`.pick-item[data-id="${CSS.escape(created.id)}"]`)?.scrollIntoView({ block: 'center' });
}
