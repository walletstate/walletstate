// Tests read the app as users do: in Ukrainian, from the translation file the production build uses.
import { registerLocaleData } from '@angular/common';
import localeUk from '@angular/common/locales/uk';
import { loadTranslations } from '@angular/localize';

import uk from '../locale/messages.uk.json';

registerLocaleData(localeUk);
$localize.locale = 'uk';
loadTranslations(uk.translations);
