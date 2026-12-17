## MODIFIED Requirements

### Requirement: Entry dialog
«Нова операція» SHALL open a dialog with the tabs «Витрата», «Дохід», «Переказ», «Обмін» and
«Розширена». The first four post the simple forms; account pickers offer active accounts of
the tree the form needs, asset pickers the account's supported assets (or all enabled assets),
and the date and time default to now in the wallet's zone, and the time
entered is read in the wallet's zone. Each simple tab has an optional
«Об'єкт» picker of the active subjects. «Розширена» edits any number of
postings (account, asset, signed amount, optional subject, tags) and shows the sum per asset live, with saving
disabled while an asset is unbalanced. Each posting there is a block, the same on every width: the account
(the widest field) with remove at the end of its line, then the subject on its own line, then the
asset (wide enough for a 12-character ticker such as an ISIN) and the amount, then the posting's
tags as an input with the placeholder «Теги»; the account and subject pickers are wide enough to
read their choice. The sum per asset appears once a posting has an amount; before that
the line is not shown. Editing an entry opens the simple tab of its kind when
its postings have that form's shape and its subjects sit exactly on that form's «s» postings
(one subject on all of them, or none), the prefilled simple tabs for an entry on `Unsorted` (see
«Completing an unsorted entry»), and «Розширена» otherwise; a retired subject already on
the entry stays selectable there. Server errors are shown by
code on the field they name; `EntryVersionConflict` explains that the entry changed and
reloads it.

#### Scenario: Member records a spending
- **WHEN** a member opens «Нова операція», keeps «Витрата», picks Mono Black, Groceries, enters 810,74 and saves
- **THEN** the dialog closes, a toast confirms it and the spending is first in «Операції»

#### Scenario: Live balance check
- **WHEN** a member adds −100 UAH and +90 UAH on «Розширена»
- **THEN** the dialog shows UAH unbalanced by −10 and saving is disabled until it is zero

#### Scenario: Member records a spending on a subject
- **WHEN** a member records a spending on Utilities and picks «Квартира» in «Об'єкт»
- **THEN** the entry page shows «Квартира» on the Utilities posting

#### Scenario: Advanced tab reads its postings
- **WHEN** a member opens «Розширена» at 1024 px and picks «[B] MonoBank › [B] Mono Black», the subject «Квартира на Оболоні, 2 кімнати» and the asset UA4000917755 on the first posting
- **THEN** all three choices are readable, the tags input reads «Теги», and «Баланс за активами» is not shown until an amount is entered
