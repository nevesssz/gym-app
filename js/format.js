// Pequenas funções de formatação e leitura de valores.

const pad = (n) => String(n).padStart(2, '0');

/** Duração em milissegundos -> "12:34" ou "1:02:03". */
export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Duração arredondada a minutos -> "55 min" ou "1 h 05 min". */
export function formatMinutes(ms) {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${pad(m)} min` : `${m} min`;
}

// As datas são guardadas em UTC (ISO), mas mostradas na hora local.
const dateFormat = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('pt-PT', {
  hour: '2-digit',
  minute: '2-digit',
});

/** "2026-11-28T18:30:00.000Z" -> "sábado, 28/11" */
export function formatDate(iso) {
  return dateFormat.format(new Date(iso));
}

/**
 * "2026-12-02T18:30:00.000Z" -> "02/12" (ou "02/12/26" com withYear),
 * para o eixo do gráfico das Estatísticas.
 */
export function formatShortDate(iso, withYear = false) {
  const d = new Date(iso);
  const day = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
  return withYear ? `${day}/${String(d.getFullYear()).slice(-2)}` : day;
}

const longDateFormat = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** Data -> "quarta-feira, 2 de dezembro" */
export function formatLongDate(date) {
  return longDateFormat.format(date);
}

const numericDateFormat = new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Data -> "05/12/2026" */
export function formatNumericDate(date) {
  return numericDateFormat.format(date);
}

const weekdayFormat = new Intl.DateTimeFormat('pt-PT', { weekday: 'long' });

/** Data -> "terça-feira" */
export function formatWeekday(date) {
  return weekdayFormat.format(date);
}

const monthFormat = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' });

/** Data -> "Dezembro de 2026" */
export function formatMonth(date) {
  return capitalize(monthFormat.format(date));
}

/** "2026-11-28T18:30:00.000Z" -> "18:30" */
export function formatTime(iso) {
  return timeFormat.format(new Date(iso));
}

/** Data local no formato AAAA-MM-DD (ordena-se bem como texto). */
export function dateStamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Data local de hoje no formato AAAA-MM-DD (para nomes de ficheiro). */
export function todayStamp() {
  return dateStamp(new Date());
}

const relativeFormat = new Intl.RelativeTimeFormat('pt-PT', { numeric: 'always' });

/**
 * Data relativa, por dias de calendário (hora local):
 * "hoje", "ontem", "há 3 dias", "há 2 semanas", "há 3 meses".
 */
export function formatRelativeDay(iso, now = new Date()) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  // Math.round: um dia com mudança de hora tem 23 ou 25 horas.
  const days = Math.round((midnight(now) - midnight(new Date(iso))) / 86_400_000);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'ontem';
  if (days < 14) return relativeFormat.format(-days, 'day');
  if (days < 60) return relativeFormat.format(-Math.floor(days / 7), 'week');
  return relativeFormat.format(-Math.floor(days / 30), 'month');
}

/** "há 3 dias" -> "Há 3 dias" */
export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const kgFormat = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });

/** 22.5 -> "22,5"; null -> "" */
export function formatKg(kg) {
  return kg === null ? '' : kgFormat.format(kg);
}

/** { kg: 24, reps: 8 } -> "24 kg × 8" */
export function formatSet(set) {
  return `${formatKg(set.kg)} kg × ${set.reps}`;
}

/** Lista de séries -> "24 kg × 8 · 24 kg × 7" */
export function formatSets(sets) {
  return sets.map(formatSet).join(' · ');
}

/**
 * Lê um número escrito pelo utilizador. Aceita vírgula ou ponto decimal.
 * Devolve null se estiver vazio, se não for um número ou se for negativo.
 */
export function parseNumber(text) {
  const clean = String(text).trim().replace(',', '.');
  if (clean === '') return null;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Arredonda a 2 casas para evitar erros de vírgula flutuante (ex.: 22.6000001). */
export function roundKg(kg) {
  return Math.round(kg * 100) / 100;
}

/** Escapa texto antes de o pôr dentro de HTML. */
export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
