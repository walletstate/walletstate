# Імпорт

| | |
| --- | --- |
| Design Artifact | <https://claude.ai/artifact/5t86fTTF5HMDEPZiZ5ZAL6> — «WalletState — імпорт» |
| Approved version | `1796937187-54fb`, approved by the owner on 2026-12-10 |
| Snapshot | `mockup/` — one static page per artboard; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-imports-mappers` |

## Screens

| File | Artboard |
| --- | --- |
| `mockup/main.html` | Імпорт · мапери · світла (1280×640): the sidebar with «Імпорт» active; the tabs «Мапери» with 3 and «Довідники» with 4; the list of mappers with format pills «JSON», «CSV» and «Комісія» |
| `mockup/lookups-dark.html` | Імпорт · довідники й порожній стан · темна (1280×900): the «Довідники» tab active with «Картки Mono», «MCC», «Контрагенти» and «Валюти» with their record counts; below it the empty state of the «Мапери» tab, «Маперів ще немає» |
| `mockup/lookup-editor.html` | Довідник MCC · світла (1280×1040): the lookup form with the «Рахунок» kind locked; the form error that names the two mappers using the lookup; one record with the «Діапазон» matcher, the range fields and the category; «Типово» set to «Інше»; delete link and save/cancel |
| `mockup/mapper-csv-dark.html` | Мапер CSV · зразок не читається · темна (1280×1000): the format and rows block with «;» separator, one skipped row and the header checkbox; the fields table with the «card» field in error; the sample pane with the unreadable-sample error box |
| `mockup/mapper-editor.html` | Мапер JSON з перевіркою · світла (1440×1760): the JSON mapper with the rows path, the fields table, the operation block (account binding, amount, asset, date, description, external ID, counterparty, fees, tags) and the sample pane with four preview rows, one of them with a ledger problem |
| `mockup/mapper-phone-dark.html` | Мапер · перевірка · телефон · темна (390×844): the «Перевірка» tab, the sample, the skipped row «Рахунок не знайдено», the same row after the card is added as a preview with its two postings, and the full-width «Зберегти» button |

## Decisions shown in the mockups

- «Імпорт» is the active item of the wide sidebar.
- The page has two tabs, «Мапери» and «Довідники», each with a count. The description line under the tabs explains what a mapper or a lookup is.
- A lookup has one of three matchers per record: «Точно», «Містить» (case-insensitive) and «Діапазон» (numbers, both bounds inclusive). Records are checked top to bottom and the first match wins; they are reordered with «Вище» and «Нижче» buttons.
- The lookup kind («Рахунки» or «Активи») and its target are locked after creation.
- «Типово» is the value used when no record matches; it may be «Не вибрано».
- A lookup still used by a mapper cannot be deleted: the form shows an error line that names the mappers («Monobank — вебхук» and «Monobank — виписка» in the MCC artboard).
- The mapper editor has three sections, «Формат і рядки», «Поля» and «Операція», beside a «Перевірка на зразку» pane. On a wide layout the pane is sticky; on the phone the editor and the check are two tabs, «Мапер» and «Перевірка».
- The account of an operation is bound either «З довідника» (a lookup maps the value to an account) or «Один рахунок» (a single account for all rows).
- A number field can be a «Дріб» transform (the integer is divided by 10^N, so −81074 becomes −810,74), with a ± toggle for the sign. The CSV format has a «Кома в дробі» switch for decimal commas.
- The counterparty is looked up through an ordered list of field chips (for example `mcc`, then `description`); each is tried in turn. A value that is not found becomes «Нерозібране» with an accent pill «невідомий контрагент».
- A fee is an extra posting in the same draft: the operation shows the main postings and then the fee postings, here «Банківські комісії».
- The preview shows counts for rows, operations, skipped rows and rows with a problem, as pills.
- A ledger problem (an operation the account does not accept, such as USD on a UAH account) is a form-error line under the draft, not a silent skip.
- Skipped rows show their reason: «Рахунок не знайдено» with the hint to add the card to the lookup, or a field that is not a number.
- An unreadable CSV sample is an error box that names the missing column and says that saving still works: «Мапер можна зберегти й так: перевірка не заважає збереженню.»

## Known gaps

- Not drawn: the loading and error states of the mapper and lookup lists. They follow `design/patterns` (`errors-states.html`).
- Not drawn: the asset-lookup variant of the mapper editor; only the counterparty and account variants are shown.
- The date «Шаблон…» input is shown only on the CSV artboard (`dd.MM.yyyy HH:mm`); the JSON date field takes its format from the value.
- Static screens: menus, tabs and sticky behaviour are drawn as their state at rest; focus, keyboard, reordering and the move between the phone tabs are not shown. Behaviour is in the spec.
- Sample data differs between artboards: mapper names, account names and amounts are drawn independently and do not add up across screens.
- Layout depends on viewport width: open a mockup page at its artboard width, or use `mockup/index.html`.
- The artifact's stylesheet upload is replaced by `../../styles.css`, and its Google Fonts link is not copied; the fonts come from `design/tokens/fonts.css`.
- The Artifact's runtime wrapper (`x-dc`, `support.js` and the per-artboard runtime script) is not copied; the artboard markup is copied as it is.
- The classes `.im-meta`, `.lk-table`, `.lk-range`, `.lk-acts`, `.mp-grid`, `.mp-col`, `.mp-t`, `.mp-bind`, `.mp-pair`, `.pv-row`, `.pv-head` and `.pv-post` are page-specific and live in each page's `<style>`, not in `design/tokens/components.css`.

## Updating

The web follows this snapshot. Edits to the Design Artifact after `1796937187-54fb` change nothing here; a new
version becomes the reference only when it is approved and snapshotted again.
