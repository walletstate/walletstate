"""Static SVG of the chart forms, for the reference page and for mockups. The web draws the same in `ui/chart/`."""
import math


def ticks(lo, hi, count=4):
    """Round axis values that cover lo..hi."""
    span = (hi - lo) or 1
    raw = span / count
    unit = 10 ** math.floor(math.log10(raw))
    step = next(unit * m for m in (1, 2, 2.5, 5, 10) if unit * m >= raw)
    first, last = math.floor(lo / step), math.ceil(hi / step)
    return [i * step for i in range(first, last + 1)]


def short(v, step):
    """A tick's label: its unit by size, its fraction digits by the step, so neighbours always differ."""
    unit, name = next(((u, n) for u, n in ((1_000_000, " млн"), (1000, " тис.")) if abs(v) >= u), (1, ""))
    text = f"{v / unit:.10f}".rstrip("0").rstrip(".")
    digits = max(0, -math.floor(math.log10(step / unit)) + 1)
    if "." in text:
        text = f"{v / unit:.{digits}f}".rstrip("0").rstrip(".")
    return text.replace(".", ",").replace("-", "−") + name


def thinned(labels, centers, marked, room=27):
    """Labels that fit: every n-th counted from the marked or the last one."""
    gap = centers[1] - centers[0] if len(centers) > 1 else room
    every = max(1, math.ceil(room / gap)) if max(map(len, labels)) > 2 else 1
    last = (marked if marked is not None else len(labels) - 1) % every
    return [label if i % every == last else "" for i, label in enumerate(labels)]


def frame(width, height, values, labels, centers, marked, left, text=short):
    top, bottom = 10, height - 24
    y = lambda v: bottom - (v - values[0]) / (values[-1] - values[0]) * (bottom - top)
    out = []
    for v in values:
        cls = "chart-zero" if v == 0 or (v == values[0] and values[0] > 0) else "chart-grid"
        out.append(f'<line class="{cls}" x1="{left}" x2="{width}" y1="{y(v):.1f}" y2="{y(v):.1f}"/>'
                   f'<text class="chart-tick" x="{left - 8}" y="{y(v) + 4:.1f}" text-anchor="end">{text(v, values[1] - values[0])}</text>')
    for i, (label, x) in enumerate(zip(thinned(labels, centers, marked), centers)):
        if label:
            cls = "chart-tick is-marked" if i == marked else "chart-tick"
            at, anchor = (width, "end") if x > width - 14 else (x, "middle")
            out.append(f'<text class="{cls}" x="{at:.1f}" y="{height - 6}" text-anchor="{anchor}">{label}</text>')
    return y, "".join(out)


def svg(width, height, name, body):
    return (f'<div class="chart-plot" tabindex="0" role="group" aria-label="{name}">'
            f'<svg viewBox="0 0 {width} {height}" aria-hidden="true">{body}</svg></div>')


def column(x, w, y0, y1, cls):
    """A bar from the zero line y0 to y1: square at the zero line, rounded at the other end."""
    h = y0 - y1
    if abs(h) < 0.5:
        return ""
    r = min(4, w / 2, abs(h))
    s = 1 if h > 0 else -1
    return (f'<path class="chart-bar {cls}" d="M{x:.1f} {y0:.1f}V{y1 + s * r:.1f}Q{x:.1f} {y1:.1f} {x + r:.1f} {y1:.1f}'
            f'H{x + w - r:.1f}Q{x + w:.1f} {y1:.1f} {x + w:.1f} {y1 + s * r:.1f}V{y0:.1f}Z"/>')


def bars(width, height, labels, points, partial=(), marked=None, name="Доходи й витрати", left=58, sides=("income", "expenses")):
    """points: (income, expenses) per step; `sides` is what is drawn of them: a pair, one, or ("result",), their difference."""
    values_of = lambda p: {"income": p[0], "expenses": p[1], "result": p[0] - p[1]}
    shown = [tuple(values_of(p)[side] for side in sides) for p in points]
    flat = [v for p in shown for v in p] + [0]
    values = ticks(min(flat), max(flat))
    band = (width - left) / len(points)
    centers = [left + band * (i + 0.5) for i in range(len(points))]
    y, axis = frame(width, height, values, labels, centers, marked, left)
    gaps = 2 * (len(sides) - 1)
    w = min(24, max(3, (band * 0.64 - gaps) / len(sides)))
    back = (f'<rect class="chart-band" x="{left + band * marked:.1f}" y="4" width="{band:.1f}" height="{height - 28}" rx="6"/>'
            if marked is not None else "")
    marks = []
    for i, values_ in enumerate(shown):
        state = " is-partial" if i in partial else ""
        x = centers[i] - (w * len(sides) + gaps) / 2
        for k, (side, v) in enumerate(zip(sides, values_)):
            marks.append(column(x + k * (w + 2), w, y(0), y(v), f"is-{side}{state}"))
    return svg(width, height, name, back + axis + "".join(marks))


def line(width, height, labels, opening, points, partial=(), marked=None, name="Чиста вартість", left=58):
    """opening: the value before the period, drawn at the start edge; points: the value at the end of each step."""
    every = ([opening] if opening is not None else []) + points
    values = ticks(min(every), max(every))
    band = (width - left - 8) / len(points)
    xs = [left + band * (i + 1) for i in range(len(points))]
    y, axis = frame(width, height, values, labels, xs, marked, left)
    path = ([(left, y(opening))] if opening is not None else []) + [(x, y(v)) for x, v in zip(xs, points)]
    d = "M" + "L".join(f"{a:.1f} {b:.1f}" for a, b in path)
    base = y(max(0, values[0]) if values[-1] > 0 else values[-1])
    body = axis + f'<path class="chart-area" d="{d}L{path[-1][0]:.1f} {base:.1f}L{path[0][0]:.1f} {base:.1f}Z"/>'
    if marked is not None:
        body += f'<line class="chart-cross" x1="{xs[marked]:.1f}" x2="{xs[marked]:.1f}" y1="4" y2="{height - 24}"/>'
    body += f'<path class="chart-line" d="{d}"/>'
    for i in sorted({len(points) - 1} | ({marked} if marked is not None else set())):
        body += f'<circle class="chart-dot{" is-partial" if i in partial else ""}" cx="{xs[i]:.1f}" cy="{y(points[i]):.1f}" r="5"/>'
    return svg(width, height, name, body)


def whole(v, step):
    """A tick of a price: written out below a million, since «1,05 тис.» does not read as a price."""
    if not 1000 <= abs(v) < 1_000_000:
        return short(v, step)
    return f"{v:,.2f}".rstrip("0").rstrip(".").replace(",", "\u00a0").replace(".", ",")


def price_line(width, height, labels, opening, points, steps, marked=None, name="Ціна", left=58):
    """A price over `steps` steps: points are {step: (value, source)} with source "market", "manual" or "exchange", labels {step: text}. A step
    without a point is a dashed level line at the last known price; `opening` is the price before the period."""
    at = sorted(points)
    every = [points[i][0] for i in at] + ([opening] if opening is not None else [])
    values = ticks(min(every), max(every))
    x = lambda i: left + (width - left - 8) / steps * (i + 1)
    y, axis = frame(width, height, values, [""], [left], None, left, whole)
    axis += "".join(f'<text class="chart-tick" x="{x(i):.1f}" y="{height - 6}" text-anchor="{"end" if x(i) > width - 14 else "middle"}">{text}</text>'
                    for i, text in labels.items())
    solid, gaps, outline = "", "", []
    before = (-1, opening) if opening is not None else None
    if before:
        outline.append((left, y(opening)))
    for i in at:
        v = points[i][0]
        if before is None or i - before[0] > 1:
            if before:
                gaps += f"M{x(before[0]):.1f} {y(before[1]):.1f}H{x(i):.1f}V{y(v):.1f}"
                outline.append((x(i), y(before[1])))
            solid += f"M{x(i):.1f} {y(v):.1f}"
        else:
            solid += ("" if solid and before[0] >= 0 else f"M{x(before[0]):.1f} {y(before[1]):.1f}") + f"L{x(i):.1f} {y(v):.1f}"
        outline.append((x(i), y(v)))
        before = (i, v)
    if before[0] < steps - 1:
        gaps += f"M{x(before[0]):.1f} {y(before[1]):.1f}H{x(steps - 1):.1f}"
        outline.append((x(steps - 1), y(before[1])))
    base = y(max(0, values[0]))
    area = "M" + "L".join(f"{a:.1f} {b:.1f}" for a, b in outline)
    body = axis + f'<path class="chart-area" d="{area}L{outline[-1][0]:.1f} {base:.1f}L{outline[0][0]:.1f} {base:.1f}Z"/>'
    if marked is not None:
        body += f'<line class="chart-cross" x1="{x(marked):.1f}" x2="{x(marked):.1f}" y1="4" y2="{height - 24}"/>'
    body += f'<path class="chart-gap" d="{gaps}"/><path class="chart-line" d="{solid}"/>'
    for i in at:
        v, source = points[i]
        cx, cy, big = x(i), y(v), i == marked
        if source == "manual":
            r = 7 if big else 5.5
            body += f'<path class="chart-mark is-manual{" is-marked" if big else ""}" d="M{cx:.1f} {cy - r:.1f}l{r} {r}l-{r} {r}l-{r} -{r}Z"/>'
        elif source == "exchange":
            body += f'<circle class="chart-mark is-exchange{" is-marked" if big else ""}" cx="{cx:.1f}" cy="{cy:.1f}" r="{6 if big else 4.5}"/>'
        elif big or i == at[-1]:
            body += f'<circle class="chart-dot" cx="{cx:.1f}" cy="{cy:.1f}" r="5"/>'
        elif i - 1 not in points and i + 1 not in points:
            body += f'<circle class="chart-point" cx="{cx:.1f}" cy="{cy:.1f}" r="3"/>'
    return svg(width, height, name, body)


def ring(shares, middle, marked=None, rest=False, link=True):
    """A ring of slices in percent, clockwise from the top; `rest` makes the last one neutral. `marked` is a slice's index."""
    total, at, body = sum(shares), 0.0, ""
    least = 3 / 360
    parts = [max(s / total, least) for s in shares]
    parts = [p / sum(parts) for p in parts]
    outer, inner, c = 98, 68, 100
    point = lambda r, t: f"{c + r * math.sin(2 * math.pi * t):.2f} {c - r * math.cos(2 * math.pi * t):.2f}"
    for i, p in enumerate(parts):
        kind = "rest" if rest and i == len(parts) - 1 else i + 1
        if len(parts) == 1:
            d = "".join(f"M{point(r, 0)}A{r} {r} 0 1 {s} {point(r, 0.5)}A{r} {r} 0 1 {s} {point(r, 0)}Z" for r, s in ((outer, 1), (inner, 0)))
        else:
            big = int(p > 0.5)
            d = (f"M{point(outer, at)}A{outer} {outer} 0 {big} 1 {point(outer, at + p)}"
                 f"L{point(inner, at + p)}A{inner} {inner} 0 {big} 0 {point(inner, at)}Z")
        at += p
        cls = f"ring-slice is-part-{kind}" + (" is-link" if link and kind != "rest" else "") + (" is-marked" if i == marked else "")
        body += f'<path class="{cls}" d="{d}"/>'
    mark = " is-marked" if marked is not None else ""
    return f'<div class="ring{mark}" aria-hidden="true"><svg viewBox="0 0 200 200">{body}</svg><p class="ring-middle">{middle}</p></div>'


def ring_view(rows, total, label="Витрати", marked=None, link=True):
    """The ring with its rows; a row is (name, amount, share, percent[, extra]) and «Решта» is a row whose name starts so."""
    has_rest = rows[-1][0].startswith("Решта")
    middle = (f"<b>{rows[marked][2]}</b><span>{rows[marked][0]}</span>" if marked is not None
              else f'<b class="amount" style="--chars:{len(total)}">{total}</b><span>{label}</span>')
    lines = ""
    for i, (name, amount, share, _, *extra) in enumerate(rows):
        rest = has_rest and i == len(rows) - 1
        tag, attrs = ("a", ' href="#"') if link and not rest else ("span", "")
        lines += (f'<li{" class=\"is-marked\"" if i == marked else ""}><i class="ring-key is-part-{"rest" if rest else i + 1}" aria-hidden="true"></i>'
                  f'<{tag} class="dash-top-name{" is-rest" if rest else ""}"{attrs}>{extra[0] if extra else ""}{name}</{tag}>'
                  f'<span class="amount">{amount}</span><span class="dash-share">{share}</span></li>')
    return f'<div class="dash-ring">{ring([r[3] for r in rows], middle, marked, has_rest, link)}<ol class="dash-top">{lines}</ol></div>'


def _sector(outer, inner, start, size, cls):
    """One sector of a ring between two radii; `start` and `size` in turns, clockwise from the top."""
    c = 100
    point = lambda r, t: f"{c + r * math.sin(2 * math.pi * t):.2f} {c - r * math.cos(2 * math.pi * t):.2f}"
    if size > 0.9999:
        d = "".join(f"M{point(r, 0)}A{r} {r} 0 1 {s} {point(r, 0.5)}A{r} {r} 0 1 {s} {point(r, 0)}Z" for r, s in ((outer, 1), (inner, 0)))
    else:
        big = int(size > 0.5)
        d = (f"M{point(outer, start)}A{outer} {outer} 0 {big} 1 {point(outer, start + size)}"
             f"L{point(inner, start + size)}A{inner} {inner} 0 {big} 0 {point(inner, start)}Z")
    return f'<path class="{cls}" d="{d}"/>'


def rings(groups, middle, marked=None):
    """Groups inside, their parts outside, both with the same edges. A group is (colour 1-8 or "rest", shares of its parts, linked);
    `marked` is (group, part), or (group, None) for a whole group."""
    whole = sum(sum(parts) for _, parts, _ in groups)
    drawn = [[max(p / whole, 3 / 360) for p in parts] for _, parts, _ in groups]
    turn, at, body = sum(map(sum, drawn)), 0.0, ""
    for g, ((colour, _, linked), sizes) in enumerate(zip(groups, drawn)):
        on = marked is not None and marked[0] == g
        size = sum(sizes) / turn
        body += _sector(79, 62, at, size, f"ring-slice is-part-{colour}" + (" is-link" if linked else "") + (" is-marked" if on else ""))
        for i, s in enumerate(sizes):
            cls = f"ring-slice is-part-{colour} is-shade-{i + 1}" + (" is-marked" if on and marked[1] in (None, i) else "")
            body += _sector(98, 82, at, s / turn, cls)
            at += s / turn
    mark = " is-marked" if marked is not None else ""
    return f'<div class="ring is-double{mark}" aria-hidden="true"><svg viewBox="0 0 200 200">{body}</svg><p class="ring-middle">{middle}</p></div>'


def rings_view(groups, total, label="Разом", marked=None, link=True):
    """Two rings with their legend; `total` is the short sum for the hole. A group is (name, amount, share, linked, parts) and a part (name, amount, share, percent);
    a name that starts with «Решта» is neutral text without a link. A group of one part is one row that names both."""
    def name(text, linked, small=False):
        rest = text.startswith("Решта")
        tag, attrs = ("a", ' href="#"') if link and linked and not rest else ("span", "")
        return f'<{tag} class="{"alloc-part" if small else "dash-top-name"}{" is-rest" if rest else ""}"{attrs}>{text}</{tag}>'

    def row(key, names, amount, share, on, cls):
        return (f'<div class="alloc-row{cls}{" is-marked" if on else ""}"><i class="ring-key {key}" aria-hidden="true"></i><span class="alloc-names">{names}</span>'
                f'<span class="amount">{amount}</span><span class="dash-share">{share}</span></div>')

    lines, drawn = "", []
    for g, (title, amount, share, linked, parts) in enumerate(groups):
        colour = "rest" if title.startswith("Решта") else g + 1
        drawn.append((colour, [p[3] for p in parts], linked and link))
        on = marked is not None and marked[0] == g
        single = len(parts) == 1
        names = name(title, linked) + (name(parts[0][0], True, True) if single and colour != "rest" else "")
        lines += "<li>" + row(f"is-part-{colour}", names, amount, share, on, "")
        if not single:
            lines += "<ol>" + "".join(
                "<li>" + row(f"is-part-{colour} is-shade-{i + 1}", name(p[0], True, True), p[1], p[2], on and marked[1] in (None, i), " is-part") + "</li>"
                for i, p in enumerate(parts)) + "</ol>"
        lines += "</li>"
    if marked is None:
        middle = f'<b style="--chars:{len(total)}">{total}</b><span>{label}</span>'
    else:
        group = groups[marked[0]]
        at = group if marked[1] is None else group[4][marked[1]]
        middle = f"<b>{at[2]}</b><span>{at[0]}</span>"
    return f'<div class="dash-ring is-double">{rings(drawn, middle, marked)}<ol class="dash-alloc">{lines}</ol></div>'


def money(v, sign=False):
    text = f"{abs(v):,.2f}".replace(",", " ").replace(".", ",") + " ₴"
    return ("−" if v < 0 else "+" if sign else "") + text


KINDS = {"income": "Доходи", "back": "Повернення витрат", "sold": "З продажу активів", "taken": "Знято з депозитів",
         "expenses": "Витрачено", "invested": "Інвестовано", "deposits": "На депозити", "returned": "Повернуто доходи"}
FLOW_COLOURS = {"back": "expenses", "sold": "invested", "taken": "deposits", "returned": "income", "rest": "rest"}
FLOW_HEAD, FLOW_ROW, FLOW_SIDE, FLOW_LEAST = 24, 26, 22, 1.5


def _flow_side(rows, scale, gap):
    """Places a side: a row is (kind, name, sum, icon); each takes the larger of its node and its line of text. Gives its rows and its end."""
    y, kind, heads, slots = FLOW_SIDE, None, [], []
    for k, _, value, *_ in rows:
        if k != kind:
            if k != "rest":
                heads.append((k, y))
                y += FLOW_HEAD
            else:
                y += 4
            kind = k
        h = max(value * scale, FLOW_LEAST)
        slot = max(h + gap, FLOW_ROW)
        slots.append((y + (slot - FLOW_ROW) / 2, y + (slot - h) / 2, h))
        y += slot
    return heads, slots, y


def flow_view(left, right, height=300, drawing=200, marked=None, link=True):
    """Income on the left, one bar, what it became on the right. `height` is the drawing with the rows beside it, `drawing` the one above them;
    a side that needs more height gets it. `marked` is (side 0/1, row)."""
    total = sum(r[2] for r in left)
    assert abs(total - sum(r[2] for r in right)) < 0.005, (total, sum(r[2] for r in right))
    fits = lambda s: max(_flow_side(side, s, 4)[2] for side in (left, right)) <= height
    lo, hi = 0.0, height / total
    for _ in range(50):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if fits(mid) else (lo, mid)
    scale = max(lo, 60 / total)
    height = max(height, *(math.ceil(_flow_side(side, scale, 4)[2]) for side in (left, right)))
    linked = lambda r: link and r[0] != "rest" and not r[1].startswith(("Решта", "Кілька активів"))

    def drawn(h, sides, scale, cls):
        top, body, nodes = (h - total * scale) / 2 + (FLOW_SIDE / 2 if cls == "is-beside" else 0), "", ""
        for s, (rows, slots) in enumerate(sides):
            at = top
            for i, (r, (_, y, n)) in enumerate(zip(rows, slots)):
                colour = FLOW_COLOURS.get(r[0], r[0])
                c = f"is-flow-{colour}" + (" is-link" if linked(r) else "") + (" is-marked" if marked == (s, i) else "")
                m = max(r[2] * scale, FLOW_LEAST)
                a, b = ((y, n), (at, m)) if s == 0 else ((at, m), (y, n))
                x0, x1 = (0, 49) if s == 0 else (51, 100)
                mx = (x0 + x1) / 2
                body += (f'<path class="flow-band {c}" d="M{x0} {a[0]:.1f}C{mx} {a[0]:.1f} {mx} {b[0]:.1f} {x1} {b[0]:.1f}'
                         f'V{b[0] + b[1]:.1f}C{mx} {b[0] + b[1]:.1f} {mx} {a[0] + a[1]:.1f} {x0} {a[0] + a[1]:.1f}Z"/>')
                nodes += f'<span class="flow-node {"is-in" if s == 0 else "is-out"} {c}" style="top:{y:.1f}px;height:{n:.1f}px"></span>'
                at += m
        nodes += f'<span class="flow-node is-all" style="top:{top:.1f}px;height:{total * scale:.1f}px"></span>'
        share = ""
        if marked:
            share = f'<p class="flow-share">{percent((left, right)[marked[0]][marked[1]][2], total)}</p>'
        return (f'<div class="flow-drawing {cls}" aria-hidden="true" style="--flow-h:{h}px"><svg viewBox="0 0 100 {h}" preserveAspectRatio="none">{body}</svg>{nodes}{share}</div>')

    placed = []
    for side in (left, right):  # the shorter side stands in the middle of the height
        heads, slots, end = _flow_side(side, scale, 4)
        down = (height - end) / 2
        placed.append(([(k, y + down) for k, y in heads], [(y + down, n + down, h) for y, n, h in slots], end))
    beside = drawn(height, [(left, placed[0][1]), (right, placed[1][1])], scale, "is-beside")
    gaps = lambda rows: 5 * (len(rows) - 1)
    small = (drawing - max(gaps(left), gaps(right))) / total
    stacked = []
    for rows in (left, right):
        y, slots = (drawing - total * small - gaps(rows)) / 2, []
        for r in rows:
            n = max(r[2] * small, FLOW_LEAST)
            slots.append((0, y, n))
            y += n + 5
        stacked.append((rows, slots))
    above = drawn(drawing, stacked, small, "is-above")

    lists = ""
    for s, (rows, (heads, slots, _)) in enumerate(zip((left, right), placed)):
        out, kind, heads = "", None, dict(heads)
        for i, (r, (y, _, _)) in enumerate(zip(rows, slots)):
            k, name, value, icon = (*r, "")[:4]
            colour = FLOW_COLOURS.get(k, k)
            if k != kind and k != "rest":
                out += ("</ul>" if out else "") + f'<p class="flow-kind" style="--y:{heads[k]:.1f}"><i class="flow-key is-flow-{colour}"></i>{KINDS[k]}</p><ul>'
            elif k != kind:
                out += ("</ul>" if out else "") + "<ul>"
            kind = k
            tag, attrs = ("a", ' href="#"') if linked(r) else ("span", "")
            plain = name.startswith(("Решта", "Кілька активів"))
            out += (f'<li class="flow-row{" is-difference" if k == "rest" else ""}{" is-marked" if marked == (s, i) else ""}" style="--y:{y:.1f}">'
                    + ('<i class="flow-key is-flow-rest" aria-hidden="true"></i>' if k == "rest" else "")
                    + f'<{tag} class="flow-name{" is-rest" if plain else ""}"{attrs} title="{name}">{icon}<span>{name}</span></{tag}>'
                    f'<span class="amount">{money(value)}</span><span class="dash-share">{percent(value, total)}</span></li>')
        lists += f'<section class="flow-side {"is-in" if s == 0 else "is-out"}" style="--flow-h:{height}px"><h4>{"Звідки" if s == 0 else "Куди"}</h4>{out}</ul></section>'
    return f'<div class="flow{" is-marked" if marked else ""}">{above}{beside}<div class="flow-sides">{lists}</div></div>'


def percent(v, total):
    share = v / total * 100
    return "<1 %".replace("<", "&lt;") if share < 1 else f"{math.floor(share + 0.5)} %"


def flow_sums(income, expenses, invested, deposits, rest="Залишилось"):
    left = income - expenses - invested - deposits
    cells = [("income", "Доходи", income), ("expenses", "Витрати", expenses), ("invested", "Інвестовано", invested), ("deposits", "На депозити", deposits), ("rest", rest, -left if rest == "Із залишків" else left)]
    return '<dl class="flow-sums">' + "".join(
        f'<div><dt><i class="flow-key is-flow-{k}" aria-hidden="true"></i>{n}</dt><dd><span class="amount">{money(v)}</span></dd></div>' for k, n, v in cells if v or k not in ("invested", "deposits")) + "</dl>"


def meter(value, goal=None, state="", shown=None):
    """A half-circle meter from 0 to the largest of 100 %, the value and the goal; `value` None is an empty one. `state` is "met" or "missed"."""
    top = max(100, value or 0, goal or 0)
    c, r = 100, 80
    point = lambda radius, v: f"{c - radius * math.cos(math.pi * v / top):.2f} {c - radius * math.sin(math.pi * v / top):.2f}"
    body = f'<path class="meter-track" d="M{point(r, 0)}A{r} {r} 0 0 1 {point(r, top)}"/>'
    if value:
        body += f'<path class="meter-value" d="M{point(r, 0)}A{r} {r} 0 0 1 {point(r, value)}"/>'
    if top > 100:
        body += f'<path class="meter-hundred" d="M{point(70, 100)}L{point(90, 100)}"/>'
    if goal:
        body += f'<path class="meter-goal" d="M{point(67, goal)}L{point(94, goal)}"/>'
    middle = f"<b>{shown or f'{value} %'}</b>" if value is not None else '<b class="is-none">—</b>'
    # A mark is named on the outside of the arc, by its place in percent of the drawing.
    at = lambda v: f"left:{(c - 97 * math.cos(math.pi * v / top)) / 2:.1f}%;top:{(c - 97 * math.sin(math.pi * v / top)) / 1.12 + 7:.1f}%"
    hundred = f'<span class="meter-mark{" is-end" if top < 200 else ""}" style="{at(100)}">100 %</span>' if top > 100 else ""
    return (f'<div class="meter{f" is-{state}" if state else ""}"><div class="meter-drawing" aria-hidden="true">'
            f'<svg viewBox="0 0 200 112">{body}</svg>{hundred}</div><p class="meter-percent">{middle}</p></div>')


def meter_view(first, second, value, goal=None, kind=None, left_out=None, link=True, shown=None, partial=False):
    """The meter with its two sums, each (name, amount[, narrowing]); `goal` is a percentage and `kind` "AtMost" or "AtLeast"."""
    state = ""
    if goal and value is not None:
        state = "met" if (value <= goal if kind == "AtMost" else value >= goal) else "missed"
    tag = ('a', ' href="#"') if link else ('span', '')

    def line(s, of):
        narrowed = f'<small>{s[2]}</small>' if len(s) > 2 and s[2] else ""
        return (f'<div><dt>{"<span class=\"meter-of\">від</span> " if of else ""}<{tag[0]} class="meter-name"{tag[1]}>{s[0]}</{tag[0]}>{narrowed}</dt>'
                f'<dd><span class="amount">{s[1]}</span></dd></div>')
    words = {("AtMost", "met"): "у межах цілі", ("AtMost", "missed"): "більше за ціль", ("AtLeast", "met"): "ціль досягнуто",
             ("AtLeast", "missed"): "ще не досягнуто", ("AtMost", ""): "", ("AtLeast", ""): ""}
    icon = {"met": '<path d="m5 12 5 5 9-10"/>', "missed": '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v6M12 16.8h.01"/>'}
    text = ""
    if goal:
        mark = (f'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" '
                f'stroke-linejoin="round" aria-hidden="true">{icon[state]}</svg>') if state else ""
        said = words[(kind, state)]
        text = (f'<p class="meter-target{f" is-{state}" if state else ""}"><span>Ціль: {"не більше" if kind == "AtMost" else "не менше"} {goal} %</span>'
                + (f'<b>{mark}{said}</b>' if said else "") + "</p>")
    out = f'<p class="dash-note">{left_out}</p>' if left_out else ""
    some = '<span class="pill pill-warn">не все враховано</span>' if partial else ""
    return (f'<div class="meter-view">{meter(value, goal, state, shown)}<div class="meter-text">{some}'
            f'<dl class="meter-sums">{line(first, False)}{line(second, True)}</dl>{out}{text}</div></div>')
