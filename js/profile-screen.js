// Perfil (sub-ecrã do Histórico): o peso atual e as pesagens, e os dados
// (nome, idade, data de nascimento, altura), que se mudam em "Editar dados".
//
// Os dados ficam só no IndexedDB (ver profile.js). Nenhum valor pessoal no
// código: o que aparece aqui vem sempre do perfil guardado.

import {
  LIMITS,
  getProfile,
  saveProfileData,
  addWeight,
  removeWeight,
  currentWeight,
  dayToDate,
  isDay,
  ageOn,
} from './profile.js';
import {
  formatDate,
  formatShortDate,
  formatNumericDate,
  formatRelativeDay,
  formatKg,
  capitalize,
  dateStamp,
  parseNumber,
  roundKg,
  escapeHtml,
} from './format.js';
import { askForm, tell } from './dialog.js';
import { showToast, hideToast } from './toast.js';

const section = document.getElementById('profile');

// Estado do ecrã: { editing, onBack }
let state = null;

/** Abre o perfil. `onBack()` volta ao Histórico. */
export async function openProfile({ onBack }) {
  state = { editing: false, onBack };
  await render();
}

async function render() {
  const profile = await getProfile();
  if (state.editing) renderEdit(profile);
  else renderView(profile);
}

// ---------- Ver ----------

function renderView(profile) {
  const now = new Date();
  const current = currentWeight(profile);
  const age = ageOn(profile.birthDate, now);
  const dash = '<span class="secondary">—</span>';

  const weightHtml = current
    ? `<p class="stat-big tabular">${formatKg(current.kg)} <small>kg</small></p>
       <p class="caption">${capitalize(formatRelativeDay(dayToDate(current.date), now))}</p>`
    : `<p class="stat-big secondary">—</p>
       <p class="caption">Ainda sem pesagens</p>`;

  section.innerHTML = `
    <header class="screen-head">
      <button class="btn-ghost back" id="profile-back">‹ Histórico</button>
      <h1 class="title">Perfil</h1>
    </header>
    <div class="card">
      <p class="caption">Peso</p>
      ${weightHtml}
      <button class="btn btn-primary" id="profile-weigh">Registar peso</button>
    </div>
    ${profile.weights.length > 0 ? weightsHtml(profile.weights, now) : ''}
    <div class="card">
      <p class="caption">Dados</p>
      <dl class="profile-data">
        <dt class="caption">Nome</dt>
        <dd>${profile.name ? escapeHtml(profile.name) : dash}</dd>
        <dt class="caption">Idade</dt>
        <dd class="tabular">${age !== null ? `${age} anos` : dash}</dd>
        <dt class="caption">Data de nascimento</dt>
        <dd class="tabular">${profile.birthDate ? formatNumericDate(dayToDate(profile.birthDate)) : dash}</dd>
        <dt class="caption">Altura</dt>
        <dd class="tabular">${profile.heightCm !== null ? `${profile.heightCm} cm` : dash}</dd>
      </dl>
      <button class="btn" id="profile-edit">Editar dados</button>
    </div>
    <p class="caption">Guardado só neste dispositivo (e nas cópias de segurança que exportares).</p>
  `;

  section.querySelector('#profile-back').addEventListener('click', () => {
    hideToast(); // o "Desfazer" de uma pesagem só vale neste ecrã
    state.onBack();
  });
  section.querySelector('#profile-weigh').addEventListener('click', () => registerWeight(current));
  section.querySelector('#profile-edit').addEventListener('click', () => {
    hideToast();
    state.editing = true;
    render();
    window.scrollTo(0, 0);
  });
  section.querySelector('.weigh-list')?.addEventListener('click', onWeightRemove);
}

/** Pesagens, da mais recente para a mais antiga, cada uma com ×. */
function weightsHtml(weights, now) {
  const items = [...weights]
    .reverse()
    .map((w) => {
      const date = dayToDate(w.date);
      // Pesagens de outros anos levam o ano.
      const label = date.getFullYear() === now.getFullYear() ? formatDate(date) : formatShortDate(date, true);
      return `
        <li>
          <span>${label}</span>
          <span class="tabular">${formatKg(w.kg)} kg</span>
          <button class="step" data-date="${w.date}" aria-label="Apagar a pesagem de ${label}">×</button>
        </li>`;
    })
    .join('');
  return `
    <div class="card">
      <p class="caption">Pesagens</p>
      <ul class="weigh-list">${items}</ul>
    </div>`;
}

/** "Registar peso": diálogo com o peso (o último, para acertar) e a data (hoje). */
async function registerWeight(current) {
  const today = dateStamp(new Date());
  const values = await askForm(
    'Registar peso',
    [
      { name: 'kg', label: 'Peso (kg)', value: current ? formatKg(current.kg) : '', inputmode: 'decimal' },
      { name: 'date', label: 'Data', value: today, type: 'date', max: today },
    ],
    {
      detail: 'Uma pesagem por dia: se já houver uma nesse dia, é substituída.',
      confirmLabel: 'Registar',
      validate: ({ kg, date }) => {
        const n = parseNumber(kg);
        if (!n || n > LIMITS.kgMax) return `O peso tem de ser um número entre 0 e ${LIMITS.kgMax}.`;
        if (!isDay(date)) return 'Escolhe a data.';
        if (date > today) return 'A data não pode ser no futuro.';
        return '';
      },
    },
  );
  if (!values) return;

  try {
    await addWeight({ date: values.date, kg: roundKg(parseNumber(values.kg)) });
  } catch (error) {
    showError(error);
    return;
  }
  await render();
}

/** × numa pesagem: apaga logo e mostra "Pesagem apagada · Desfazer". */
async function onWeightRemove(event) {
  const button = event.target.closest('[data-date]');
  if (!button) return;
  button.disabled = true;

  let removed;
  try {
    removed = await removeWeight(button.dataset.date);
  } catch (error) {
    showError(error);
    return;
  }
  await render();
  if (!removed) return;

  showToast('Pesagem apagada', {
    actionLabel: 'Desfazer',
    onAction: async () => {
      await addWeight(removed);
      if (state && !state.editing && !section.hidden) await render();
    },
  });
}

// ---------- Editar dados ----------

function renderEdit(profile) {
  const today = dateStamp(new Date());
  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Editar dados</h1>
      <p class="caption">Todos os campos são opcionais.</p>
    </header>
    <div class="card">
      <label class="field">
        <span class="caption">Nome</span>
        <input class="text-input" id="pf-name" autocomplete="off" maxlength="${LIMITS.nameLength}">
      </label>
      <label class="field">
        <span class="caption">Data de nascimento</span>
        <input class="text-input" id="pf-birth" type="date" max="${today}">
      </label>
      <label class="field">
        <span class="caption">Altura (cm)</span>
        <input class="text-input" id="pf-height" inputmode="numeric" autocomplete="off">
      </label>
    </div>
    <p class="form-error" id="pf-error" role="alert"></p>
    <nav class="bottom-bar bottom-bar-tabbar edit-bar">
      <button class="btn" id="pf-cancel">Cancelar</button>
      <button class="btn btn-primary" id="pf-save">Guardar</button>
    </nav>
  `;

  // Os valores entram pelas propriedades (não pelo HTML), por isso não precisam de escape.
  section.querySelector('#pf-name').value = profile.name ?? '';
  section.querySelector('#pf-birth').value = profile.birthDate ?? '';
  section.querySelector('#pf-height').value = profile.heightCm ?? '';

  section.querySelector('#pf-cancel').addEventListener('click', () => leaveEdit());
  section.querySelector('#pf-save').addEventListener('click', saveData);
}

async function leaveEdit() {
  state.editing = false;
  await render();
  window.scrollTo(0, 0);
}

async function saveData() {
  const today = dateStamp(new Date());
  const name = section.querySelector('#pf-name').value.trim();
  const birth = section.querySelector('#pf-birth').value;
  const heightText = section.querySelector('#pf-height').value.trim();
  const height = parseNumber(heightText);
  const error = section.querySelector('#pf-error');

  let problem = '';
  if (birth && (!isDay(birth) || birth > today || birth < '1900-01-01')) {
    problem = 'A data de nascimento não é válida.';
  } else if (heightText && (height === null || height < LIMITS.heightMin || height > LIMITS.heightMax)) {
    problem = `A altura tem de estar entre ${LIMITS.heightMin} e ${LIMITS.heightMax} cm.`;
  }
  if (problem) {
    error.textContent = problem;
    return;
  }

  try {
    await saveProfileData({
      name: name || null,
      birthDate: birth || null,
      heightCm: heightText ? Math.round(height) : null,
    });
  } catch (e) {
    showError(e);
    return;
  }
  await leaveEdit();
}

function showError(error) {
  console.error(error);
  tell('Não foi possível gravar', error.message);
}
