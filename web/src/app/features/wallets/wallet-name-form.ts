import { signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';

/** The create-wallet form shared by the first-wallet screen and the dialog. */
export function walletNameForm() {
  const model = signal({ name: '' });
  return form(model, (p) => {
    required(p.name, { message: $localize`:@@wallet.nameRequired:Enter a wallet name.` });
  });
}
