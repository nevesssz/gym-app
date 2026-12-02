// Aviso temporário em baixo, com uma ação opcional.
// Ex.: showToast('Treino apagado', { actionLabel: 'Desfazer', onAction: restaurar })
//
// Substitui os diálogos de confirmação quando a ação se pode desfazer:
// a ação acontece logo e o aviso dá uns segundos para voltar atrás.

const toast = document.getElementById('toast');
let timer = null;

export function showToast(message, { actionLabel = '', onAction = null, duration = 6000 } = {}) {
  clearTimeout(timer);

  const text = document.createElement('span');
  text.textContent = message;
  toast.replaceChildren(text);

  if (actionLabel) {
    const button = document.createElement('button');
    button.className = 'btn-ghost toast-action';
    button.textContent = actionLabel;
    button.addEventListener('click', () => {
      hideToast();
      onAction?.();
    });
    toast.append(button);
  }

  toast.hidden = false;
  timer = setTimeout(hideToast, duration);
}

export function hideToast() {
  clearTimeout(timer);
  toast.hidden = true;
  toast.replaceChildren();
}
