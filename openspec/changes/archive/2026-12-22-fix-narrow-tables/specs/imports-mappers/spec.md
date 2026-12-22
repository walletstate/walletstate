## MODIFIED Requirements

### Requirement: Mapper editor
The mapper page (`/imports/mappers/new`, `/imports/mappers/:mapperId`) SHALL edit the mapper in
sections — «Формат і рядки» (format, items path or CSV options), «Поля» (one row per field:
name, source, type and its transform), «Операція» (pickers for the account, asset and
counterpart lookups and the fixed accounts, field pickers offering fields of the required type,
fees, tags) — next to a **preview pane**: a text area for the sample and, once it has text, the
result refreshed shortly after each change, with the total, then per row the drafts as postings
(account, signed amount, asset), skipped rows with their reason, and problems highlighted. Where
the page has less than 980 px for both, on the phone layout included, the preview is a tab after
the form. A field whose row does not fit the form is a block with captions: name and source, then
type and transform. Server errors in the form are shown on the field they name; preview errors
(`MapperSampleUnreadable`) are shown in the pane, and the preview never blocks saving.

#### Scenario: Live preview
- **GIVEN** a member edits «Monobank» with a pasted webhook body
- **WHEN** they change the counterpart lookup to «MCC»
- **THEN** shortly after, the pane shows the row's draft Mono Black −810,74 ₴ / Groceries +810,74 ₴

#### Scenario: Skipped row in the preview
- **WHEN** the pasted body names an unknown card
- **THEN** the pane shows the row as skipped: «Рахунок не знайдено: xyz»

#### Scenario: Unreadable sample
- **WHEN** a member pastes text that is not JSON into a `Json` mapper's preview
- **THEN** the pane says the sample cannot be read, and «Зберегти» stays available

#### Scenario: A mapper in a narrow window
- **WHEN** a member opens «Новий мапер» with the window 900 px or 390 px wide
- **THEN** the form and the check are two tabs, the name of every field and the chosen option of every select are whole, and the page has no horizontal scroll
