## Why

Two screens squeeze their text until it cannot be read when the window is narrower than a wide desktop:

- «Об'єкти» → «Інструменти»: in «До запису» the fixed columns leave the names 44 to 70 px between 768 and 1100 px of
  window, so they read «Деп…» and their details take one word per line.
- The mapper page: the check beside the form always takes 440 px. At 900 px the inputs of «Поля» are 4 to 12 px of text
  wide, and the selects cut «Текст» and «Не вибрано»; on a phone the five columns of «Поля» do not fit either.

## What Changes

- «До запису»: on a page narrower than 1020 px the actions go under the sum and the names take the freed width. Long
  names wrap instead of being cut. The names start where the approved mockup has them.
- The mapper page shows the form and the check side by side only where both fit (from 980 px of content); below that
  they are the two tabs the phone already had.
- «Поля»: the columns have fixed widths that fit every type and date format; where the row does not fit, a field is a
  block with captions, as the records of a lookup are on a phone.

## Capabilities

### New Capabilities
- None

### Modified Capabilities
- `imports-mappers`: when the check is a tab, and the fields as blocks

## Impact

- **Design:** `design/tokens/components.css` (the rows of «До запису»)
- **Web:** the mapper page; e2e checks at 1440, 1100, 900 and 390 px
- No server, contract or migration change; no wallet data involved
