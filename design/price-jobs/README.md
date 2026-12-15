# Ціни з джерел

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-15 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-price-integrations` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/jobs-1280.html` | «Адміністрування → Ціни з джерел»: the four jobs in a table with the last run (status, time, prices or the reason), the next run and «Запустити» |
| `mockup/job-running-1280.html` | «Курси НБУ»: facts about the job, the run history with a manual range run still `Триває` at the top, the note that currencies come from the catalogue by ISO 4217 (no «Активи» section) |
| `mockup/job-problems-1280.html` | «Криптовалюти (CoinGecko)»: an opened run «З проблемами» with its problem (ticker, date, message), a past range run, and the «Активи» section with keys |
| `mockup/run-range-1280.html` | The run dialog of «Курси НБУ»: «Одна дата» / «Проміжок», from and to, the 366-day hint |
| `mockup/run-today-1280-dark.html` | The run dialog of «Фонди Inzhur», dark: only today, with the reason |
| `mockup/mapping-dialog-1280.html` | «Додати актив» to «Фонди Inzhur»: the global-asset picker and «Ключ у джерелі» with the error «Цей ключ уже має інший актив» |
| `mockup/job-empty-phone.html` | «ОВДП: накопичений купон» on a phone: no runs yet («Ще не було запусків») and no assets («Активів ще немає» with «Додати актив») |
| `mockup/jobs-phone-dark.html` | The jobs list on a phone, dark: rows with the status and a run button |
| `mockup/jobs-error-tablet.html` | The jobs list failed to load: retry and request id |

## Decisions shown in the mockups

- The admin side bar gets «Ціни з джерел» after «Користувачі»; a job page goes back to the list with
  «‹ Ціни з джерел» on wide screens and the back button on a phone.
- Status chips: `Succeeded` «Успішно» (positive), `PartlyFailed` «З проблемами» (warning), `Failed`
  «Не вдалося» (negative), `Running` «Триває» (accent with a dot). No new component.
- A run row opens in place to show its problems; the row has a caret.
- The job page is one column: «Про завдання» (source, schedule, what it loads, how far back it can
  reload, «Запустити»), «Запуски», then «Активи» for jobs with a mapping. The key column is shown only
  for jobs with keys; «ОВДП: накопичений купон» has assets without keys.
- The run dialog offers «Проміжок» only for jobs with history; a today-only job shows the date
  disabled with the reason.
- Times are in the browser's zone; the schedule is stated as «щодня о 03:00 за Києвом».

## Known gaps

- Sample data is made up.
- Not drawn: the loading skeleton (the standard one from `components/states.html`), the
  edit-key dialog (the add dialog with the asset fixed), the remove confirmation (the standard
  destructive pattern), a job page on a phone with a long history (the tables scroll like other
  report tables).
