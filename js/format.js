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

const longDateFormat = new Intl.DateTimeFormat('pt-PT', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** Data -> "quarta-feira, 2 de dezembro" */
export function formatLongDate(date) {
  return longDateFormat.format(date);
}

/** "2026-11-28T18:30:00.000Z" -> "18:30" */
export function formatTime(iso) {
  return timeFormat.format(new Date(iso));
}

/** Data local de hoje no formato AAAA-MM-DD (para nomes de ficheiro). */
export function todayStamp() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const kgFormat = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });

/** 22.5 -> "22,5"; null -> "" */
export function formatKg(kg) {
  return kg === null ? '' : kgFormat.format(kg);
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
