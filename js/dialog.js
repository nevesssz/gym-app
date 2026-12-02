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
    button.className = 'btn' + (b.primary ? ' btn-primary' : '') + (b.danger ? ' btn-danger' : '');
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
