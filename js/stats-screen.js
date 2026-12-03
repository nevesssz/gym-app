// Separador Estatísticas (v3), de cima para baixo:
//  1. o mês à vista (‹ ›) e o resumo desse mês;
//  2. o calendário do mês: dias com treino na cor do tipo; tocar abre o detalhe;
//  3. a evolução por exercício (e por variante, se tiver várias): gráfico
//     (Chart.js) e tabela das sessões.
// Os cálculos vêm de workouts.js e progress.js; aqui só se desenha.

import {
  TYPE_LABELS,
  WEEKLY_GOAL,
  getAllWorkouts,
  exercisesFor,
  exerciseName,
  workoutsByDay,
  monthSummary,
} from './workouts.js';
import {
  DEFAULT_VARIANT,
  exerciseHistory,
  exercisesWithHistory,
  variantsWithHistory,
  lastUsedVariant,
  estimatedOneRepMax,
} from './progress.js';
import { variantsOf, variantName } from './library.js';
import {
  formatMonth,
  formatDate,
  formatShortDate,
  formatTime,
  formatKg,
  formatSet,
  formatSets,
  dateStamp,
  escapeHtml,
} from './format.js';
import { ask } from './dialog.js';

const section = document.getElementById('stats');

const WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

// O que o gráfico mostra de cada sessão, a partir da melhor série.
const METRICS = {
  kg: {
    label: 'Peso',
    caption: 'Peso da melhor série de cada sessão (kg)',
    value: (best) => best.kg,
    tooltip: (best) => formatSet(best),
  },
  orm: {
    label: '1RM estimado',
    caption: '1RM estimado (Epley) a partir da melhor série (kg)',
    value: (best) => Math.round(estimatedOneRepMax(best) * 10) / 10, // 1 casa decimal
    tooltip: (best) => `${formatKg(Math.round(estimatedOneRepMax(best) * 10) / 10)} kg (${formatSet(best)})`,
  },
};

// Estado do separador, só em memória. Fica igual ao voltar do detalhe de um
// treino (o mesmo mês, o mesmo exercício e a mesma variante).
const state = { year: 0, month: 0, exerciseId: null, variant: null, metric: 'kg', onOpenWorkout: null };
let workouts = []; // só os terminados, do mais antigo para o mais recente
let chart = null; // gráfico desenhado, para o destruir antes de desenhar outro
let drawCount = 0; // ver drawChart()

/**
 * Desenha o separador.
 * `onOpenWorkout(id)` abre o detalhe de um treino (o mesmo do Histórico).
 * `keepMonth`: true ao voltar do detalhe (fica no mês que estava à vista);
 * false ao tocar no separador (volta ao mês atual).
 */
export async function renderStats({ onOpenWorkout, keepMonth = false }) {
  state.onOpenWorkout = onOpenWorkout;
  workouts = (await getAllWorkouts()).filter((w) => w.endedAt !== null);
  destroyChart();

  const header = '<header class="screen-head"><h1 class="title">Estatísticas</h1></header>';

  if (workouts.length === 0) {
    section.innerHTML = `
      ${header}
      <div class="card">
        <p>Ainda não há treinos terminados.</p>
        <p class="secondary">As estatísticas aparecem depois do primeiro treino.</p>
      </div>`;
    return;
  }

  if (!keepMonth) {
    const now = new Date();
    state.year = now.getFullYear();
    state.month = now.getMonth();
  }
  clampMonth(); // ex.: apagou-se o único treino do mês que estava à vista

  section.innerHTML = `
    ${header}
    <div class="stats-month" id="stats-month"></div>
    <div class="card" id="stats-exercise"></div>`;
  drawMonth();
  drawExercise();
}

// ---------- Mês ----------

/** Número do mês para comparar meses de anos diferentes. */
const monthIndex = (year, month) => year * 12 + month;

/** Meses que se podem ver: do mês do primeiro treino até ao mês atual. */
function monthBounds() {
  const first = new Date(workouts[0].startedAt);
  const now = new Date();
  return {
    min: monthIndex(first.getFullYear(), first.getMonth()),
    max: monthIndex(now.getFullYear(), now.getMonth()),
  };
}

function clampMonth() {
  const { min, max } = monthBounds();
  const index = Math.min(max, Math.max(min, monthIndex(state.year, state.month)));
  state.year = Math.floor(index / 12);
  state.month = index % 12;
}

function moveMonth(delta) {
  const date = new Date(state.year, state.month + delta, 1);
  state.year = date.getFullYear();
  state.month = date.getMonth();
  drawMonth();
}

function drawMonth() {
  const { min, max } = monthBounds();
  const current = monthIndex(state.year, state.month);
  const byDay = workoutsByDay(workouts);
  const container = section.querySelector('#stats-month');

  container.innerHTML = `
    <div class="month-nav">
      <button class="btn-ghost" id="month-prev" aria-label="Mês anterior" ${current <= min ? 'disabled' : ''}>‹</button>
      <h2 class="month-title">${formatMonth(new Date(state.year, state.month, 1))}</h2>
      <button class="btn-ghost" id="month-next" aria-label="Mês seguinte" ${current >= max ? 'disabled' : ''}>›</button>
    </div>
    ${summaryHtml(monthSummary(workouts, state.year, state.month))}
    ${calendarHtml(byDay)}
  `;

  container.querySelector('#month-prev').addEventListener('click', () => moveMonth(-1));
  container.querySelector('#month-next').addEventListener('click', () => moveMonth(1));
  container.querySelector('.calendar').addEventListener('click', (event) => {
    const button = event.target.closest('[data-day]');
    if (button) openDay(byDay.get(button.dataset.day));
  });
}

function summaryHtml({ count, goal, avgMs, perfectWeeks }) {
  const percent = Math.min(100, Math.round((count / goal) * 100));
  const avg = avgMs === null ? '—' : `${Math.round(avgMs / 60000)} <small>min</small>`;
  return `
    <div class="card">
      <div class="summary">
        <div>
          <p class="caption">Treinos</p>
          <p class="stat-value tabular">${count} <small>/ ${goal}</small></p>
        </div>
        <div>
          <p class="caption">Duração média</p>
          <p class="stat-value tabular">${avg}</p>
        </div>
        <div>
          <p class="caption">Semanas perfeitas</p>
          <p class="stat-value tabular">${perfectWeeks}</p>
        </div>
      </div>
      <div class="progress" role="progressbar" aria-label="Treinos face ao objetivo do mês"
           aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${count}">
        <span style="width: ${percent}%"></span>
      </div>
      <p class="caption">Objetivo: ${WEEKLY_GOAL} treinos por semana</p>
    </div>`;
}

// ---------- Calendário ----------
// Sete colunas (seg–dom). Fica fora de um cartão para cada dia medir pelo
// menos 48 px de largura num iPhone de 375 px (dentro de um cartão eram 44).

function calendarHtml(byDay) {
  const { year, month } = state;
  const today = dateStamp(new Date());
  const lead = (new Date(year, month, 1).getDay() + 6) % 7; // dias vazios antes do dia 1
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let cells = WEEKDAYS.map((d) => `<span class="cal-weekday caption" aria-hidden="true">${d}</span>`).join('');
  cells += '<span></span>'.repeat(lead);

  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month, day);
    const key = dateStamp(date);
    const list = byDay.get(key);
    const todayClass = key === today ? ' today' : '';
    if (list) {
      // Com dois treinos no mesmo dia, a cor é a do último (como na grelha do Início).
      const types = list.map((w) => TYPE_LABELS[w.type]).join(' e ');
      cells += `
        <button class="cal-day ${list.at(-1).type}${todayClass}" data-day="${key}"
                aria-label="${formatDate(date)}: ${types}"><span>${day}</span></button>`;
    } else {
      cells += `<span class="cal-day${todayClass}"><span>${day}</span></span>`;
    }
  }

  return `
    <div class="calendar tabular">${cells}</div>
    <div class="legend caption" aria-hidden="true">
      <span><i class="swatch upper"></i>${TYPE_LABELS.upper}</span>
      <span><i class="swatch lower"></i>${TYPE_LABELS.lower}</span>
      <span><i class="swatch today"></i>Hoje</span>
    </div>`;
}

/** Abre o treino de um dia; se houver dois, pergunta qual. */
async function openDay(list) {
  let id = list[0].id;
  if (list.length > 1) {
    id = await ask(
      'Qual dos treinos?',
      [
        ...list.map((w) => ({ label: `${TYPE_LABELS[w.type]} · ${formatTime(w.startedAt)}`, value: w.id })),
        { label: 'Cancelar', value: '' },
      ],
      formatDate(list[0].startedAt),
    );
    if (!id) return;
  }
  state.onOpenWorkout(id);
}

// ---------- Evolução por exercício ----------

/**
 * Exercícios para o seletor, só os que têm registos: os do plano agrupados
 * por tipo e pela ordem do plano; no fim, os que já saíram do plano.
 */
function exerciseGroups() {
  const withHistory = exercisesWithHistory(workouts);
  const groups = [];
  const inPlan = new Set();

  for (const [type, label] of Object.entries(TYPE_LABELS)) {
    const exercises = exercisesFor(type);
    for (const e of exercises) inPlan.add(e.id);
    const items = exercises.filter((e) => withHistory.has(e.id)).map((e) => ({ id: e.id, name: e.name }));
    if (items.length > 0) groups.push({ label, items });
  }

  const others = [...withHistory]
    .filter((id) => !inPlan.has(id))
    .map((id) => ({ id, name: exerciseName(id) }));
  if (others.length > 0) groups.push({ label: 'Fora do plano', items: others });

  return groups;
}

function drawExercise() {
  const container = section.querySelector('#stats-exercise');
  const groups = exerciseGroups();
  const ids = groups.flatMap((g) => g.items.map((item) => item.id));

  if (ids.length === 0) {
    container.innerHTML = `
      <p class="caption">Evolução por exercício</p>
      <p class="secondary">Ainda não há séries registadas.</p>`;
    return;
  }
  if (!ids.includes(state.exerciseId)) state.exerciseId = ids[0];

  const options = groups
    .map((g) => `
      <optgroup label="${g.label}">
        ${g.items.map((item) => `
          <option value="${escapeHtml(item.id)}" ${item.id === state.exerciseId ? 'selected' : ''}>
            ${escapeHtml(item.name)}
          </option>`).join('')}
      </optgroup>`)
    .join('');

  const segments = Object.entries(METRICS)
    .map(([key, m]) => `
      <button class="segment" data-metric="${key}" aria-pressed="${key === state.metric}">${m.label}</button>`)
    .join('');

  container.innerHTML = `
    <p class="caption">Evolução por exercício</p>
    <div class="select-wrap">
      <select class="select" id="exercise-select" aria-label="Exercício">${options}</select>
    </div>
    <div class="select-wrap" id="variant-wrap">
      <select class="select" id="variant-select" aria-label="Variante"></select>
    </div>
    <div class="segmented" role="group" aria-label="Valor no gráfico">${segments}</div>
    <div class="exercise-progress" id="exercise-progress"></div>`;

  container.querySelector('#exercise-select').addEventListener('change', (event) => {
    state.exerciseId = event.target.value;
    state.variant = null; // passa para a última variante usada neste exercício
    drawVariants();
    drawProgress();
  });
  container.querySelector('#variant-select').addEventListener('change', (event) => {
    state.variant = event.target.value;
    drawProgress();
  });
  container.querySelector('.segmented').addEventListener('click', (event) => {
    const button = event.target.closest('[data-metric]');
    if (!button || button.dataset.metric === state.metric) return;
    state.metric = button.dataset.metric;
    for (const s of container.querySelectorAll('.segment')) {
      s.setAttribute('aria-pressed', String(s === button));
    }
    drawProgress();
  });

  drawVariants();
  drawProgress();
}

/**
 * Variantes do exercício escolhido que têm registos: pela ordem da
 * biblioteca e, no fim, as que já não estão lá. Os pesos não se comparam
 * entre variantes, por isso o gráfico mostra uma de cada vez.
 */
function exerciseVariants() {
  const withHistory = variantsWithHistory(workouts, state.exerciseId);
  const known = variantsOf(state.exerciseId).map((v) => v.id);
  return [...known.filter((id) => withHistory.has(id)), ...[...withHistory].filter((id) => !known.includes(id))];
}

/** Seletor de variante: só aparece se o exercício tiver registos em mais de uma. */
function drawVariants() {
  const variants = exerciseVariants();
  if (!variants.includes(state.variant)) state.variant = lastUsedVariant(workouts, state.exerciseId);

  section.querySelector('#variant-wrap').hidden = variants.length < 2;
  section.querySelector('#variant-select').innerHTML = variants
    .map((id) => `
      <option value="${escapeHtml(id)}" ${id === state.variant ? 'selected' : ''}>
        ${escapeHtml(variantName(state.exerciseId, id))}
      </option>`)
    .join('');
}

/** Gráfico (ou o valor, se só houver uma sessão) e a tabela das sessões. */
function drawProgress() {
  destroyChart();
  const container = section.querySelector('#exercise-progress');
  const sessions = exerciseHistory(workouts, state.exerciseId, state.variant);
  const metric = METRICS[state.metric];
  // Sem seletor (uma só variante com registos), diz qual é se não for a padrão.
  const onlyVariant =
    section.querySelector('#variant-wrap').hidden && state.variant !== DEFAULT_VARIANT
      ? ` · ${escapeHtml(variantName(state.exerciseId, state.variant))}`
      : '';
  // Datas com o ano só se as sessões passarem de um ano para outro.
  const withYear =
    new Date(sessions[0].date).getFullYear() !== new Date(sessions.at(-1).date).getFullYear();

  let top;
  if (sessions.length === 1) {
    // Um gráfico com um só ponto não diz nada: mostra-se o valor.
    const { best, date } = sessions[0];
    top = `
      <div>
        <p class="stat-value tabular">${formatKg(metric.value(best))} <small>kg</small></p>
        <p class="caption tabular">${formatSet(best)} · ${formatDate(date)}${onlyVariant}</p>
      </div>
      <p class="caption">Só há uma sessão. O gráfico aparece a partir da segunda.</p>`;
  } else {
    const first = formatKg(metric.value(sessions[0].best));
    const last = formatKg(metric.value(sessions.at(-1).best));
    top = `
      <p class="caption">${metric.caption}${onlyVariant}</p>
      <div class="chart">
        <canvas id="exercise-chart" role="img"
                aria-label="${metric.label}: de ${first} kg para ${last} kg em ${sessions.length} sessões"></canvas>
      </div>`;
  }

  const rows = sessions
    .slice()
    .reverse() // a mais recente primeiro
    .map((s) => `
      <tr>
        <td>${formatShortDate(s.date, withYear)}</td>
        <td>${formatSets(s.sets)}</td>
      </tr>`)
    .join('');

  container.innerHTML = `
    ${top}
    <table class="sessions tabular">
      <thead><tr><th scope="col">Data</th><th scope="col">Séries</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;

  if (sessions.length > 1) drawChart(sessions, metric, withYear);
}

// ---------- Gráfico (Chart.js) ----------

let chartLib = null;

/**
 * Carrega lib/chart.umd.min.js só na primeira vez que é preciso (não atrasa
 * o arranque da app). O ficheiro está na cache do service worker, por isso
 * também funciona offline. Devolve o Chart.
 */
function loadChartLib() {
  chartLib ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'lib/chart.umd.min.js';
    script.onload = () => resolve(window.Chart);
    script.onerror = () => {
      chartLib = null; // tenta outra vez da próxima
      script.remove();
      reject(new Error('Não foi possível carregar o gráfico.'));
    };
    document.head.append(script);
  });
  return chartLib;
}

function destroyChart() {
  drawCount++; // um desenho que ainda esteja à espera do Chart.js fica sem efeito
  chart?.destroy();
  chart = null;
}

async function drawChart(sessions, metric, withYear) {
  // Se entretanto se escolher outro exercício (ou mudar de ecrã), este
  // desenho já não vale: drawCount muda e o de baixo pára.
  const ticket = ++drawCount;
  let Chart;
  try {
    Chart = await loadChartLib();
  } catch (error) {
    console.error(error);
    const box = section.querySelector('.chart');
    if (box) box.outerHTML = `<p class="secondary">${error.message}</p>`;
    return;
  }
  // Espera pela próxima volta do browser: o app.js só mostra o separador
  // depois de renderStats() acabar, e um gráfico criado num ecrã escondido
  // fica com 0 × 0 px (o Chart.js mede o contentor ao criar o gráfico).
  await new Promise((resolve) => setTimeout(resolve));
  const canvas = section.querySelector('#exercise-chart');
  if (ticket !== drawCount || !canvas) return;

  // O canvas não lê variáveis CSS: vão-se buscar os valores do design system.
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();
  const px = (name) => parseFloat(token(name));
  const accent = token('--color-accent');
  const line = token('--color-line');
  const text = token('--color-text');

  Chart.defaults.font.family = token('--font');
  Chart.defaults.font.size = px('--text-xs');
  Chart.defaults.color = token('--color-text-2');

  chart = new Chart(canvas, {
    type: 'line',
    data: {
      labels: sessions.map((s) => formatShortDate(s.date, withYear)),
      datasets: [
        {
          data: sessions.map((s) => metric.value(s.best)),
          borderColor: accent,
          backgroundColor: accent, // cor dos pontos
          borderWidth: 2,
          pointRadius: 3,
          pointHoverRadius: 5,
          tension: 0, // linhas retas entre sessões
          fill: false, // sem área pintada por baixo da linha
        },
      ],
    },
    options: {
      animation: false, // sem animações decorativas
      responsive: true,
      maintainAspectRatio: false, // a altura vem do CSS (.chart)
      // Tocar em qualquer ponto da largura mostra a sessão mais próxima
      // (não é preciso acertar no ponto com o dedo).
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: token('--color-raised'),
          borderColor: line,
          borderWidth: 1,
          titleColor: text,
          bodyColor: text,
          titleFont: { weight: 600 },
          bodyFont: { size: px('--text-sm') },
          padding: px('--space-1'),
          cornerRadius: px('--radius'),
          displayColors: false,
          callbacks: {
            title: (items) => formatDate(sessions[items[0].dataIndex].date),
            label: (item) => metric.tooltip(sessions[item.dataIndex].best),
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: line },
          ticks: { maxRotation: 0, autoSkipPadding: px('--space-2') },
        },
        y: {
          grace: '5%', // um pouco de folga acima e abaixo da linha
          grid: { color: line },
          border: { display: false },
          ticks: { maxTicksLimit: 5, callback: (value) => formatKg(value) },
        },
      },
    },
  });
}
