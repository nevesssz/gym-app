// Separador "Histórico": lista dos treinos terminados (do mais recente para
// o mais antigo, por mês) e, no fundo, a cópia de segurança.

import { workoutName, getAllWorkouts, importWorkouts, durationMs } from './workouts.js';
import { recordsByWorkout } from './progress.js';
import { formatDate, formatTime, formatMinutes, formatMonth, escapeHtml } from './format.js';
import { ask, tell } from './dialog.js';
import { exportWorkouts, readBackupFile } from './backup.js';
import { importLibrary } from './library.js';
import { importRoutines } from './routines.js';
import { getAppVersion } from './pwa.js';

const section = document.getElementById('history');

const plural = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/**
 * Desenha o Histórico.
 * `onOpen(id)` abre o detalhe do treino com esse id.
 */
export async function renderHistory({ onOpen }) {
  const workouts = await getAllWorkouts();
  // O treino a meio não entra: está no ecrã principal ("Continuar treino").
  const completed = workouts.filter((w) => w.endedAt !== null);
  const records = recordsByWorkout(workouts);

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Histórico</h1>
    </header>
    ${completed.length > 0 ? listHtml(completed, records) : emptyHtml()}
    ${backupHtml(workouts.length)}
  `;

  for (const item of section.querySelectorAll('.history-item')) {
    item.addEventListener('click', () => onOpen(item.dataset.id));
  }
  setupExport();
  setupImport({ onOpen });
  showVersion();
}

// ---------- Lista ----------

function emptyHtml() {
  return `
    <div class="card">
      <p class="secondary">Ainda não há treinos terminados.</p>
    </div>`;
}

function listHtml(completed, records) {
  let html = '';
  let month = '';

  // Do mais recente para o mais antigo, com um título por mês.
  for (let i = completed.length - 1; i >= 0; i--) {
    const w = completed[i];
    const label = formatMonth(new Date(w.startedAt));
    if (label !== month) {
      if (month) html += '</div>';
      html += `<h2 class="caption month-head">${label}</h2><div class="history-list">`;
      month = label;
    }
    html += itemHtml(w, records.get(w.id)?.length ?? 0);
  }
  return html + '</div>';
}

function itemHtml(w, recordCount) {
  const exercisesText = plural(w.exercises.length, 'exercício', 'exercícios');
  const recordsText =
    recordCount > 0 ? ` · <span class="accent-text">${plural(recordCount, 'recorde', 'recordes')}</span>` : '';

  return `
    <button class="card-button history-item" data-id="${w.id}">
      <span class="card-head">
        <span>${formatDate(w.startedAt)} · <span class="tabular">${formatTime(w.startedAt)}</span></span>
        <span class="secondary tabular">${formatMinutes(durationMs(w))}</span>
      </span>
      <span class="caption">
        <span class="tag">${escapeHtml(workoutName(w))}</span>
        ${exercisesText}${recordsText}
      </span>
    </button>`;
}

// ---------- Cópia de segurança ----------

function backupHtml(total) {
  return `
    <section class="backup">
      <h2 class="caption month-head">Cópia de segurança</h2>
      <div class="card">
        <p>${plural(total, 'treino', 'treinos')}, guardados só neste dispositivo.</p>
        <p class="secondary">Exporta de vez em quando para teres uma cópia de segurança. A cópia inclui os treinos guardados e a biblioteca de exercícios (com o que criaste na app).</p>
        <div class="actions">
          <button class="btn" id="export">Exportar</button>
          <button class="btn" id="import">Importar</button>
          <input type="file" id="import-file" accept=".json,application/json" hidden>
        </div>
      </div>
      <p class="caption" id="app-version"></p>
    </section>`;
}

function setupExport() {
  section.querySelector('#export').addEventListener('click', async () => {
    try {
      const count = await exportWorkouts();
      if (count === 0) tell('Ainda não há treinos.', 'O ficheiro foi criado, mas está vazio.');
    } catch (error) {
      console.error(error);
      tell('Não foi possível exportar', error.message);
    }
  });
}

function setupImport({ onOpen }) {
  // O botão "Importar" abre o seletor de ficheiros (o <input> está escondido).
  const fileInput = section.querySelector('#import-file');
  section.querySelector('#import').addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // permite escolher o mesmo ficheiro outra vez
    if (!file) return;

    let workouts, library, routines;
    try {
      ({ workouts, library, routines } = await readBackupFile(file));
    } catch (error) {
      tell('Ficheiro inválido', error.message);
      return;
    }
    if (workouts.length === 0 && !library && !routines) {
      tell('O ficheiro não tem treinos.');
      return;
    }

    const count = plural(workouts.length, 'treino', 'treinos');
    let detail =
      'Os treinos com a mesma data de início são substituídos pelos do ficheiro. Os outros ficam como estão.';
    if (routines) {
      detail +=
        ' Os treinos guardados do ficheiro juntam-se aos deste dispositivo: nada é apagado e, nos repetidos, ganha o ficheiro.';
    }
    if (library) {
      detail +=
        ' A biblioteca de exercícios do ficheiro junta-se à deste dispositivo: nada é apagado e, nos exercícios e variantes repetidos, ganha o ficheiro.';
    }
    const answer = await ask(
      workouts.length > 0 ? `Importar ${count}?` : 'Importar a cópia de segurança?',
      [
        { label: 'Importar', value: 'import', primary: true },
        { label: 'Cancelar', value: '' },
      ],
      detail,
    );
    if (answer !== 'import') return;

    try {
      // Primeiro a biblioteca (não apaga nada), para os treinos guardados e
      // os treinos feitos já encontrarem os seus exercícios e variantes.
      if (library) await importLibrary(library);
      if (routines) await importRoutines(routines);
      await importWorkouts(workouts);
    } catch (error) {
      console.error(error);
      tell('Não foi possível importar', error.message);
      return;
    }
    await tell(
      workouts.length > 0 ? `${count} importado${workouts.length === 1 ? '' : 's'}.` : 'Cópia de segurança importada.',
    );
    await renderHistory({ onOpen }); // atualiza a lista e o total
  });
}

/** Versão da app em uso, para confirmar que o iPhone já tem a última. */
async function showVersion() {
  const version = await getAppVersion();
  const el = section.querySelector('#app-version');
  if (!el) return; // o ecrã foi redesenhado entretanto
  el.textContent = version ? `Versão ${version} · funciona sem rede` : 'Ainda sem cache offline';
}
