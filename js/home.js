// Ecrã principal: foguinhos, progresso da semana, começar (ou continuar) um
// treino, grelha de atividade e recordes recentes.

import {
  WEEKLY_GOAL,
  getAllWorkouts,
  findActiveWorkout,
  computeFlames,
  countThisWeek,
  trainedDays,
  workoutName,
  startOfWeek,
  discardWorkout,
  durationMs,
} from './workouts.js';
import { recentRecords, DEFAULT_VARIANT } from './progress.js';
import { variantName, exerciseName } from './library.js';
import {
  formatDate,
  formatLongDate,
  formatTime,
  formatMinutes,
  formatKg,
  formatRelativeDay,
  formatWeekday,
  capitalize,
  dateStamp,
  roundKg,
  escapeHtml,
} from './format.js';
import { ask } from './dialog.js';

const section = document.getElementById('home');

/** Semanas (colunas) da grelha de atividade. */
const GRID_WEEKS = 16;

// Os traços de logo.svg. O viewBox corta a margem à volta do triângulo e o
// traço é mais grosso (ver .brand svg no CSS) para se ler em tamanho pequeno.
const LOGO_SVG = `
  <svg viewBox="13 10.5 74 74" aria-hidden="true">
    <path d="M26 79 L84 79 L50 16 L16 79"/>
    <path d="M35 72 L73 72 L50 30 L27 72"/>
    <path d="M45 65 L62 65 L50 44 L38 65"/>
  </svg>`;

// Chama dos foguinhos, em traço como os ícones dos separadores.
const FLAME_SVG = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3c.6 3.6 5.5 6.2 5.5 12.5a5.5 5.5 0 0 1-11 0c0-2.4 1.1-4.2 2.4-5.5.3 2 1.3 3.1 2.6 3.5C10.6 10 10.7 6.2 12 3z"/>
  </svg>`;

/**
 * Desenha o ecrã principal.
 * `onStart()` abre a página de escolha (os treinos guardados).
 * `onOpenWorkout(workout)` abre o ecrã de treino (para continuar um a meio).
 */
export async function renderHome({ onStart, onOpenWorkout }) {
  const workouts = await getAllWorkouts();
  const active = findActiveWorkout(workouts);
  const now = new Date();

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title brand">${LOGO_SVG}Delta Growth</h1>
      <p class="caption">${formatLongDate(now)}</p>
    </header>
    ${flamesCardHtml(computeFlames(workouts, now), workouts.some((w) => w.endedAt !== null))}
    ${weekCardHtml(countThisWeek(workouts, now))}
    ${active ? activeHtml(active) : '<button class="btn btn-primary" id="start">Começar treino</button>'}
    ${activityCardHtml(trainedDays(workouts), now)}
    ${recordsCardHtml(recentRecords(workouts), now)}
  `;

  if (active) {
    section.querySelector('#continue').addEventListener('click', () => onOpenWorkout(active));
    section.querySelector('#discard').addEventListener('click', async () => {
      const answer = await ask(
        'Descartar o treino em curso?',
        [
          { label: 'Descartar', value: 'discard' },
          { label: 'Cancelar', value: '' },
        ],
        'As séries registadas neste treino são apagadas.',
      );
      if (answer === 'discard') {
        await discardWorkout(active);
        await renderHome({ onStart, onOpenWorkout });
      }
    });
  } else {
    section.querySelector('#start').addEventListener('click', onStart);
  }
}

// ---------- Foguinhos ----------

/**
 * `flames`: o resultado de computeFlames. `hasHistory`: já houve treinos
 * terminados (com 0 foguinhos, perderam-se; sem treinos, ainda não começou).
 */
function flamesCardHtml({ count, daysLeft, deadline }, hasHistory) {
  let hint;
  if (count === 0) {
    hint = hasHistory ? 'Treina para recomeçar a contagem' : 'O primeiro treino acende o primeiro foguinho';
  } else if (daysLeft === 0) {
    hint = '<span class="accent-text">Treina hoje para não os perderes</span>';
  } else if (daysLeft === 1) {
    hint = 'Treina até amanhã';
  } else {
    hint = `Treina até ${formatWeekday(deadline)}`;
  }

  return `
    <div class="card">
      <p class="flame-count${count === 0 ? ' is-out' : ''}">
        ${FLAME_SVG}
        <span class="tabular">${count} <small>${count === 1 ? 'foguinho' : 'foguinhos'}</small></span>
      </p>
      <p class="caption">${hint}</p>
    </div>`;
}

// ---------- Progresso da semana ----------

function weekCardHtml(thisWeek) {
  // Um marcador por treino do objetivo (4).
  let markers = '';
  for (let i = 0; i < WEEKLY_GOAL; i++) {
    markers += `<span class="${i < thisWeek ? 'done' : ''}"></span>`;
  }
  const perfect = thisWeek >= WEEKLY_GOAL ? '<span class="accent-text">Semana perfeita</span> · ' : '';

  return `
    <div class="card">
      <div class="card-head">
        <p class="caption">Esta semana</p>
        <p class="caption">${perfect}<span class="week-count tabular">${thisWeek}/${WEEKLY_GOAL}</span></p>
      </div>
      <div class="week-bar week-bar-lg" aria-hidden="true">${markers}</div>
    </div>`;
}

// ---------- Treino por terminar ----------

function activeHtml(workout) {
  return `
    <div class="card">
      <p class="caption">Treino por terminar</p>
      <p>
        <span class="tag">${escapeHtml(workoutName(workout))}</span>
        começou ${formatDate(workout.startedAt)} às
        <span class="tabular">${formatTime(workout.startedAt)}</span>
      </p>
      <p class="caption tabular">Há ${formatMinutes(durationMs(workout))}</p>
      <button class="btn btn-primary" id="continue">Continuar treino</button>
      <button class="btn" id="discard">Descartar treino</button>
    </div>`;
}

// ---------- Grelha de atividade ----------
// Colunas = semanas (a mais antiga à esquerda, a atual à direita),
// linhas = dias (segunda em cima, domingo em baixo). Só HTML + CSS: o CSS
// enche a grelha coluna a coluna (grid-auto-flow: column).

function activityCardHtml(days, now) {
  const today = dateStamp(now);
  const day = startOfWeek(now);
  day.setDate(day.getDate() - (GRID_WEEKS - 1) * 7); // segunda-feira da 1.ª coluna

  let cells = '';
  let trained = 0;
  for (let i = 0; i < GRID_WEEKS * 7; i++) {
    const key = dateStamp(day);
    if (key > today) {
      // Dias que ainda não chegaram: ficam vazios (AAAA-MM-DD compara-se como texto).
      cells += '<span class="future"></span>';
    } else {
      const names = days.get(key); // ex.: "Upper" ou "Upper e Lower"; undefined sem treino
      if (names) trained++;
      const classes = [names ? 'trained' : '', key === today ? 'today' : ''].filter(Boolean).join(' ');
      const label = names ? `${formatDate(day)} · ${names}` : formatDate(day);
      cells += `<span class="${classes}" title="${escapeHtml(label)}"></span>`;
    }
    day.setDate(day.getDate() + 1);
  }

  const daysText = trained === 1 ? '1 dia' : `${trained} dias`;
  return `
    <div class="card">
      <div class="card-head">
        <p class="caption">Últimas ${GRID_WEEKS} semanas</p>
        <p class="caption tabular">${daysText} com treino</p>
      </div>
      <div class="activity" style="--weeks: ${GRID_WEEKS}" role="img"
           aria-label="Treinos das últimas ${GRID_WEEKS} semanas: ${daysText} com treino">
        ${cells}
      </div>
      <div class="legend caption" aria-hidden="true">
        <span><i class="swatch trained"></i>Treino</span>
        <span><i class="swatch today"></i>Hoje</span>
      </div>
    </div>`;
}

// ---------- Recordes recentes ----------

function recordsCardHtml(records, now) {
  if (records.length === 0) {
    return `
      <div class="card">
        <p class="caption">Recordes recentes</p>
        <p class="secondary">Aparecem aqui quando bateres o teu maior peso num exercício.</p>
      </div>`;
  }

  // A variante só se escreve quando não é a padrão (ex.: "Cable curl · Be-Fit").
  const name = (r) =>
    r.variant === DEFAULT_VARIANT
      ? exerciseName(r.exerciseId)
      : `${exerciseName(r.exerciseId)} · ${variantName(r.exerciseId, r.variant)}`;

  const items = records.map((r) => `
    <li>
      <span>${escapeHtml(name(r))}</span>
      <span class="record-kg tabular">${formatKg(r.kg)} kg</span>
      <span class="caption tabular">
        ${capitalize(formatRelativeDay(r.date, now))} · +${formatKg(roundKg(r.kg - r.previousKg))} kg
      </span>
    </li>`).join('');

  return `
    <div class="card">
      <p class="caption">Recordes recentes</p>
      <ul class="records">${items}</ul>
    </div>`;
}
