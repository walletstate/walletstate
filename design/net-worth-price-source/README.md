# Ціни для чистої вартості

| | |
| --- | --- |
| Status | Approved by the owner on 2026-12-23 |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `openspec/changes/add-net-worth-price-source` |

## Screens

| File | Screen |
| --- | --- |
| `mockup/networth-1600.html` | «Чиста вартість» in «Аналітика» by market prices: the select «Ціни» beside the currency, and under the chart the asset valued by own prices above what is not counted |
| `mockup/networth-phone-dark.html` | The same on a phone, dark, with the end of June marked: both lines are of that day |
| `mockup/home-1600.html` | «Огляд» with «Чиста вартість» and «Чиста вартість у часі», both by market prices: the figure equals the last value of the line |
| `mockup/editor-trend-1600.html` | The editor of «Чиста вартість у часі» with «Ціни» under the step and the currency |
| `mockup/editor-figure-phone.html` | The editor of «Чиста вартість» on a phone, «Ціни» under the currencies |
| `mockup/states-1280.html` | One card per state: all prices as before, everything has market prices, own prices together with what is not counted, a marked point with own prices, several assets, the narrowest card. The titles name the state; in the app they are the cards' own |

## Decisions shown in the mockups

- «Усі ціни» is the default and adds nothing to a screen; only «Ринкові ціни» is said in a card.
- «За власними цінами» is quiet text, not a warning: the sum is complete. The names lead to the assets, where their prices are.
- It stands above «Не враховано», which stays for what has no price at all.
- In «Аналітика» both lines follow the marked point. In a card they are of the last point, and a marked one with own prices has the mark «є власні ціни».
- The select is called «Ціни» and its hint in the editor says what «Ринкові ціни» leaves out.

## Known gaps

- Sample data is made up.
- Described in the spec and not drawn: the select with «Усі ціни» chosen (the screens look as before), the two marks of one point together, the cards on a phone.
- «Топ категорій» as a pie chart (`add-dashboard-category-pie-card`) is not on these pages.
