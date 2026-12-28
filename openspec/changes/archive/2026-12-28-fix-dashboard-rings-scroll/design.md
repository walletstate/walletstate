## Context

`.dash-card-body` is the scroller of every card. The diagram and its rows are one grid, `.dash-ring`, used by `TwoLevelRings`, `DashRing` and the one ring of `AllocationView`. The rows stand beside the
diagram from 400 px of the card's inside width (`@container`), and under it below that.

## Goals / Non-Goals

**Goals:** the diagram never leaves the view while its rows are read; one behaviour in all such cards.

**Non-Goals:** other cards, a new layout of narrow cards.

## Decisions

**1. The head stays out of the scroller; the diagram is sticky inside it.** What follows the head goes into one `.dash-scroll`. In it the diagram has `position: sticky`. The scroll bar stands at the right edge of the
card, and the wheel works over the diagram too. Alternative: a scroller for the rows alone. With several assets it needs a scroller each, and the wheel over the diagram would do nothing.

**2. The styles decide by the size of the card.** From 400 px wide and 200 px high inside (three rows of the grid) `.dash-scroll` scrolls; otherwise `.dash-card-body` does, as now. Never both. The height can be asked
only where the grid gives one, so the body becomes a size container only there; the phone and the preview in the editor keep their natural height.

**3. The diagram takes the smaller of its column and the height left** (`cqh`), not less than 120 px. If a long filter leaves even less, the end of the rows still brings the lower edge of the diagram into view.

**4. Notes about the rows** («Нижче нуля», «Усі сектори», «Не враховано») go into the column of the rows, so the diagram does not move at the end either.

**5. Several assets:** the heading with the total of an asset stays above its own diagram, on one line, and both give way to those of the next asset. Each asset is a block of its own (`.dash-part`), so a heading never
stays over the diagram of another one.

**6. Keyboard.** The check «does it scroll» leaves `CardFrame` for a directive on both elements: whichever scrolls gets `tabindex="0"`; the inner one is also a group named after the card.

**7. A ring starts at the top of its rows** instead of the middle of them; rows shorter than the ring stay centred beside it, as now.

## Risks

- Older browsers without `cqh` or height queries keep the present behaviour.
- `container-type: size` ignores the content's own height; it is set only on cards in the grid of fixed rows.
