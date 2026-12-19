## MODIFIED Requirements

### Requirement: Filter of a card on the dashboard
A card with a filter SHALL name its period (the name of a preset, or the dates) with the dates it
covers. When the filter sets anything else, the card SHALL say by what it is narrowed: the first
two values as the filter chips name them and the number of the others.

«Операції» names its period without the dates of a preset, and «За весь час» when it has none.

A card SHALL link to «Операції» with its filter, and a card of sums also to «Аналітика» with its
filter and comparison and with each asset on its own (`in=own`), as the card shows them.
In «Топ категорій» a category's row links to «Операції» as its sum in «Аналітика» does, and a
folder's row to the entries of the categories it sums, in that asset. Both screens then show the
same figures or the entries behind them. A preview has no links.

#### Scenario: Narrowed card
- **GIVEN** a card of «Цей місяць» with the account «Mono Black», the category «Кафе» and the tag `trip=lviv`
- **WHEN** a member opens the dashboard
- **THEN** it reads «Цей місяць» with its dates, «Рахунок: Mono Black», «Категорія: Кафе» and that there is 1 more

#### Scenario: From the card to the analytics
- **WHEN** a member follows «Аналітика» on that card
- **THEN** «Аналітика» opens with the same period, account, category and tag, each asset on its own, and the same sums

#### Scenario: Folder narrowed by the filter
- **GIVEN** a card by folders whose filter has only the category «Кафе» of the folder «Їжа»
- **WHEN** a member follows the row «Їжа»
- **THEN** «Операції» lists entries of «Кафе», not of the other categories of «Їжа»
