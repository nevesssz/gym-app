// Separador "Dados": cópia de segurança (exportar / importar).

import { getAllWorkouts, importWorkouts } from './workouts.js';
import { ask, tell } from './dialog.js';
import { exportWorkouts, readBackupFile } from './backup.js';
import { getAppVersion } from './pwa.js';

const section = document.getElementById('data');

const plural = (n) => (n === 1 ? '1 treino' : `${n} treinos`);

/** Desenha o separador Dados. */
export async function renderData() {
  const workouts = await getAllWorkouts();

  section.innerHTML = `
    <header class="screen-head">
      <h1 class="title">Dados</h1>
    </header>
    <div class="card">
      <p class="stat-value tabular">${plural(workouts.length)}</p>
      <p class="secondary">
        Guardados só neste dispositivo. Exporta de vez em quando para teres
        uma cópia de segurança.
      </p>
    </div>
    <div class="actions">
      <button class="btn btn-primary" id="export">Exportar</button>
      <button class="btn" id="import">Importar</button>
      <input type="file" id="import-file" accept=".json,application/json" hidden>
    </div>
    <p class="caption" id="app-version"></p>
  `;

  setupExport();
  setupImport();

  // Versão da app em uso, para confirmar que o iPhone já tem a última.
  const version = await getAppVersion();
  section.querySelector('#app-version').textContent = version
    ? `Versão ${version} · funciona sem rede`
    : 'Ainda sem cache offline';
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

function setupImport() {
  // O botão "Importar" abre o seletor de ficheiros (o <input> está escondido).
  const fileInput = section.querySelector('#import-file');
  section.querySelector('#import').addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = ''; // permite escolher o mesmo ficheiro outra vez
    if (!file) return;

    let workouts;
    try {
      workouts = await readBackupFile(file);
    } catch (error) {
      tell('Ficheiro inválido', error.message);
      return;
    }
    if (workouts.length === 0) {
      tell('O ficheiro não tem treinos.');
      return;
    }

    const answer = await ask(
      `Importar ${plural(workouts.length)}?`,
      [
        { label: 'Importar', value: 'import', primary: true },
        { label: 'Cancelar', value: '' },
      ],
      'Os treinos com a mesma data de início são substituídos pelos do ficheiro. Os outros ficam como estão.',
    );
    if (answer !== 'import') return;

    try {
      await importWorkouts(workouts);
    } catch (error) {
      console.error(error);
      tell('Não foi possível importar', error.message);
      return;
    }
    await tell(`${plural(workouts.length)} importado${workouts.length === 1 ? '' : 's'}.`);
    await renderData(); // atualiza o total
  });
}
