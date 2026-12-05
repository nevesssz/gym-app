// Perguntas ao utilizador com o <dialog> nativo do browser.
//
// Uso:
//   const answer = await ask('Terminar treino?', [
//     { label: 'Terminar', value: 'yes', primary: true },
//     { label: 'Voltar', value: '' },
//   ]);
//
// Devolve o `value` do botão escolhido, ou null se a caixa for fechada
// (tecla Esc) ou se o botão tiver value ''.

const dialog = document.getElementById('dialog');

export function ask(message, buttons, detail = '') {
  // Um <form method="dialog"> fecha a caixa ao carregar num botão e guarda
  // o value desse botão em dialog.returnValue.
  const form = document.createElement('form');
  form.method = 'dialog';

  const title = document.createElement('p');
  title.className = 'dialog-message';
  title.textContent = message;
  form.append(title);

  if (detail) {
    const p = document.createElement('p');
    p.className = 'dialog-detail';
    p.textContent = detail;
    form.append(p);
  }

  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  for (const b of buttons) {
    const button = document.createElement('button');
    button.value = b.value;
    button.textContent = b.label;
    button.className = b.primary ? 'btn btn-primary' : 'btn';
    actions.append(button);
  }
  form.append(actions);

  dialog.replaceChildren(form);
  dialog.returnValue = '';

  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue || null);
    dialog.showModal();
  });
}

/** Aviso simples com um único botão "OK". */
export function tell(message, detail = '') {
  return ask(message, [{ label: 'OK', value: 'ok', primary: true }], detail);
}

/**
 * Pergunta com campos de texto (ex.: o nome de uma variante nova).
 *   fields: [{ name, label, value?, placeholder?, inputmode?, type?, max? }]
 *     type: ex. 'date' (o seletor de datas do sistema); max: o valor máximo.
 *   validate(values): devolve a mensagem de erro, ou '' se estiver tudo bem.
 *     Com erro, a caixa fica aberta e mostra a mensagem.
 * Devolve { [name]: texto sem espaços nas pontas }, ou null se cancelar.
 */
export function askForm(message, fields, { detail = '', confirmLabel = 'OK', validate = () => '' } = {}) {
  const form = document.createElement('form');
  form.method = 'dialog';

  const title = document.createElement('p');
  title.className = 'dialog-message';
  title.textContent = message;
  form.append(title);

  if (detail) {
    const p = document.createElement('p');
    p.className = 'dialog-detail';
    p.textContent = detail;
    form.append(p);
  }

  const inputs = {};
  for (const f of fields) {
    const label = document.createElement('label');
    label.className = 'field';
    const caption = document.createElement('span');
    caption.className = 'caption';
    caption.textContent = f.label;
    const input = document.createElement('input');
    input.className = 'text-input';
    if (f.type) input.type = f.type;
    if (f.max) input.max = f.max;
    input.autocomplete = 'off';
    input.value = f.value ?? '';
    input.placeholder = f.placeholder ?? '';
    if (f.inputmode) input.inputMode = f.inputmode;
    label.append(caption, input);
    form.append(label);
    inputs[f.name] = input;
  }

  const error = document.createElement('p');
  error.className = 'dialog-error';
  error.setAttribute('role', 'alert');
  form.append(error);

  // O botão de confirmar vem primeiro: "Enter" no teclado carrega no
  // primeiro botão do formulário.
  const actions = document.createElement('div');
  actions.className = 'dialog-actions';
  for (const [label, value, className] of [
    [confirmLabel, 'ok', 'btn btn-primary'],
    ['Cancelar', '', 'btn'],
  ]) {
    const button = document.createElement('button');
    button.value = value;
    button.textContent = label;
    button.className = className;
    actions.append(button);
  }
  form.append(actions);

  const read = () => Object.fromEntries(Object.entries(inputs).map(([k, input]) => [k, input.value.trim()]));

  form.addEventListener('submit', (event) => {
    if (event.submitter?.value !== 'ok') return; // "Cancelar": fecha
    const message = validate(read());
    if (message) {
      event.preventDefault(); // fica aberta
      error.textContent = message;
    }
  });

  dialog.replaceChildren(form);
  dialog.returnValue = '';

  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === 'ok' ? read() : null);
    dialog.showModal();
  });
}
