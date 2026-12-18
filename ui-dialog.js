export function askText(label, initial = '') {
  const dialog = document.createElement('dialog');
  const form = document.createElement('form');
  form.method = 'dialog';
  const field = document.createElement('label');
  const input = document.createElement('input');
  input.value = initial;
  field.append(label, input);
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancelar';
  cancel.onclick = () => dialog.close();
  const save = document.createElement('button');
  save.textContent = 'Confirmar';
  save.value = 'save';
  form.append(field, cancel, save);
  dialog.append(form);
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'save' ? input.value : null);
      dialog.remove();
    }, { once: true });
    dialog.showModal();
    input.focus();
  });
}
