import os
import sys

import charts

REPO = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "design", "components")

P = {
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "search": '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    "table": '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M4 14.5h16M10 10v9"/>',
    "more": '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    "check": '<path d="m5 12 5 5 9-10"/>',
    "x": '<path d="M6 6l12 12M18 6 6 18"/>',
    "alert": '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',
    "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    "calendar": '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
    "caret": '<path d="m6 9 6 6 6-6"/>',
    "folder": '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    "card": '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/>',
    "cash": '<rect x="3" y="7" width="18" height="10" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    "cart": '<path d="M4 5h2l2 10h10l2-7H7"/><circle cx="9" cy="19" r="1"/><circle cx="17" cy="19" r="1"/>',
    "home": '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
    "car": '<path d="M5 16V11l2-5h10l2 5v5M5 16h14M7 16v2M17 16v2"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
    "gift": '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0"/>',
    "plane": '<path d="m3 13 18-7-7 18-2-8z"/>',
    "coin": '<circle cx="12" cy="12" r="8"/><path d="M12 7v10M9.5 9.5h3.5a1.5 1.5 0 0 1 0 3h-2a1.5 1.5 0 0 0 0 3H14"/>',
    "upload": '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
    "edit": '<path d="M4 20h4l10-10-4-4L4 16z"/>',
    "trash": '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    "wallet": '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a1 1 0 0 1-1-1z"/><path d="M4 7l11-3v3M16 13h1"/>',
    "filters": '<path d="M4 6h16M7 12h10M10 18h4"/>',
    "link": '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    "copy": '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',
    "people": '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.4a6 6 0 0 1 3 5.6"/>',
    "grip": '<path d="M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01"/>',
    "inbox": '<path d="M4 13h4l2 3h4l2-3h4M4 13l2-8h12l2 8v6H4z"/>',
    "forward": '<path d="M5 12h14M13 6l6 6-6 6"/>',
    "incoming": '<path d="M12 16V5M7 10l5-5 5 5M5 19h14"/>',
    "exchange": '<path d="M7 4v14M7 18l-3-3M7 18l3-3M17 20V6M17 6l-3 3M17 6l3 3"/>',
}


def icon(name, size=18):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" '
            f'stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{P[name]}</svg>')


def brand_mark(size=18):
    with open(os.path.join(REPO, "design", "brand", "mark.svg"), encoding="utf-8") as f:
        return f.read().strip().replace("<svg ", f'<svg width="{size}" height="{size}" aria-hidden="true" ', 1)


def group(title, body, cls="ref-row"):
    return f'<div class="ref-group"><h3>{title}</h3><div class="{cls}">{body}</div></div>'


def cell(caption, body):
    return f'<div class="ref-cell">{body}<span class="ref-caption">{caption}</span></div>'


def btns():
    out = []
    for v, label in [("primary", "Основна"), ("ghost", "Другорядна"), ("soft", "Нейтральна"), ("danger", "Небезпечна (незворотні дії)")]:
        row = "".join([
            cell("типово", f'<button class="btn btn-{v}">Зберегти</button>'),
            cell("hover", f'<button class="btn btn-{v} is-hover">Зберегти</button>'),
            cell("focus", f'<button class="btn btn-{v} is-focus">Зберегти</button>'),
            cell("disabled", f'<button class="btn btn-{v}" disabled>Зберегти</button>'),
            cell("з іконкою", f'<button class="btn btn-{v}">{icon("plus", 16)} Нова операція</button>'),
        ])
        out.append(group(label, row))
    sizes = "".join(cell(s, f'<button class="btn btn-primary {c}">Зберегти</button>')
                    for s, c in [("sm", "btn-sm"), ("md", ""), ("lg", "btn-lg")])
    out.append(group("Розміри", sizes))
    return "".join(out)


def icon_btns():
    row = "".join([
        cell("типово", f'<button class="icon-btn" aria-label="Пошук">{icon("search")}</button>'),
        cell("hover", f'<button class="icon-btn is-hover" aria-label="Пошук">{icon("search")}</button>'),
        cell("focus", f'<button class="icon-btn is-focus" aria-label="Пошук">{icon("search")}</button>'),
        cell("disabled", f'<button class="icon-btn" disabled aria-label="Пошук">{icon("search")}</button>'),
        cell("меню", f'<button class="icon-btn" aria-label="Більше">{icon("more")}</button>'),
    ])
    return group("Стани", row)


def inputs():
    f = lambda label, inp, extra="": f'<div class="field"><label>{label}</label>{inp}{extra}</div>'
    body = "".join([
        f("Назва рахунку", '<input class="input" placeholder="Напр. Mono Black">', '<span class="field-hint">Як рахунок видно у списках</span>'),
        f("Назва рахунку (focus)", '<input class="input is-focus" value="Mono Black">'),
        f("Назва рахунку (error)", '<input class="input is-error" value="">', '<span class="field-error">Вкажіть назву рахунку</span>'),
        f("Назва рахунку (disabled)", '<input class="input" value="Нерозібране" disabled>'),
        f("Сума (велике поле)", '<input class="input input-lg mono" value="1 234,50">'),
    ])
    return group("Поле з підписом, підказкою і помилкою", body, "ref-stack")


def selects():
    opt = '<option>Гривня — UAH</option><option>Долар — USD</option>'
    f = lambda label, cls, extra="", dis="": f'<div class="field"><label>{label}</label><select class="select {cls}" {dis}>{opt}</select>{extra}</div>'
    body = f("Актив", "") + f("Актив (focus)", "is-focus") + \
        f("Актив (error)", "is-error", '<span class="field-error">Оберіть актив</span>') + f("Актив (disabled)", "", "", "disabled")
    long = ('<div class="field" style="max-width:220px"><label>Рахунок (довга назва)</label><select class="select">'
            '<option>[B] MonoBank › [B] Mono Black · 7 315,60 ₴</option></select></div>')
    in_row = ('<div class="card" style="width:100%"><div class="row"><div class="row-main"><label class="row-title" for="ref-rc">Валюта звітності</label>'
              '<div class="row-sub">У ній показано підсумки й аналітику гаманця.</div></div>'
              '<select class="select" id="ref-rc"><option>UAH · Hryvnia</option></select></div></div>')
    return (group("Стани", body, "ref-stack")
            + group("Довге значення обрізається «…»; у рядку списку список має свою ширину, на телефоні — під текстом", long + in_row, "ref-stack"))


def checks():
    chk = lambda cls, label, on="": f'<label class="row-check"><span class="checkbox {on} {cls}">{icon("check", 13) if on else ""}</span>{label}</label>'
    sw = lambda cls, extra="": f'<button class="switch {cls}" {extra} aria-label="Активний"></button>'
    c = "".join([
        cell("вимкнено", chk("", "Показувати неактивні")),
        cell("увімкнено", chk("", "Показувати неактивні", "on")),
        cell("focus", chk("is-focus", "Показувати неактивні")),
        cell("disabled", chk("disabled", "Показувати неактивні")),
    ])
    s = "".join([
        cell("вимкнено", sw("")), cell("увімкнено", sw("on")), cell("focus", sw("is-focus")), cell("disabled", sw("", "disabled")),
    ])
    return group("Чекбокс", c) + group("Перемикач", s)


def chips():
    ch = "".join([
        cell("рахунок", f'<span class="chip" style="background:var(--accent-soft);color:var(--accent-2)">{icon("card")}</span>'),
        cell("категорія", f'<span class="chip" style="background:var(--warn-soft);color:var(--warn)">{icon("cart")}</span>'),
        cell("актив", '<span class="chip chip-asset" style="background:var(--surface-hi);color:var(--text)">UAH</span>'),
        cell("sm", '<span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text)">VM</span>'),
        cell("lg", f'<span class="chip chip-lg" style="background:var(--pos-soft);color:var(--pos)">{icon("cash", 22)}</span>'),
    ])
    pills = "".join([
        cell("дохід", '<span class="pill pill-pos">+12%</span>'),
        cell("витрата", '<span class="pill pill-neg">−4%</span>'),
        cell("акцент", '<span class="pill pill-accent">Owner</span>'),
        cell("увага", '<span class="pill pill-warn">Записується</span>'),
        cell("з крапкою", '<span class="pill pill-accent pill-dot">Активний</span>'),
    ])
    filters = "".join([
        cell("натиснута", '<button class="pill pill-filter" aria-pressed="true">Усі типи</button>'),
        cell("звичайна", '<button class="pill pill-filter" aria-pressed="false">Криптовалюта</button>'),
        cell("фокус", '<button class="pill pill-filter is-focus" aria-pressed="false" style="box-shadow:var(--ring)">Облігація</button>'),
    ])
    tick = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>'
    switches = "".join([
        cell(f'<button class="pill pill-filter pill-switch" aria-pressed="true">{tick}ринкова</button>', "увімкнена"),
        cell(f'<button class="pill pill-filter pill-switch" aria-pressed="false">{tick}ручна</button>', "вимкнена"),
        cell(f'<button class="pill pill-filter pill-switch" aria-pressed="true" aria-disabled="true">{tick}з обміну</button>', "остання ввімкнена"),
    ])
    return (group("Чипи (іконка сутності)", ch) + group("Пігулки (статус, зміна)", pills)
            + group("Фільтри-пігулки (кнопки, aria-pressed)", filters)
            + group("Перемикачі-пігулки (можна кілька; остання ввімкнена не вимикається)", switches))


def tags():
    t = "".join([
        '<span class="tag"><b>trip</b>japan-2026</span>',
        '<span class="tag"><b>owner</b>A</span>',
        '<span class="tag"><b>project</b>ремонт</span>',
    ])
    more = ('<span class="tag-overflow is-tabular" style="width:260px"><span class="tag-slot"><span class="tag"><b>bank</b>monobank</span></span>'
            '<span class="tag-slot"><span class="tag"><b>owner</b>A</span></span>'
            '<button class="tag-more" type="button" aria-label="Ще 1: mono-account=sample-account-0001bl">+1</button></span>')
    pop = ('<span class="tag-more is-hover">+2</span><div class="tag-pop" role="tooltip"><span class="stat-label">Усі теги</span>'
           '<span class="tag"><b>bank</b>monobank</span><span class="tag"><b>mono-account</b>sample-account-0001bl</span><span class="tag"><b>owner</b>A</span></div>')
    return (group("Тег key = value", t) + group("Теги в табличному рядку: те, що вмістилося, і «+N»", more)
            + group("«+N» при наведенні чи фокусі: усі теги рядка", pop, "ref-stack"))


def cards():
    body = (
        '<div class="card" style="width:100%">'
        '<div class="card-head"><h3>Баланс</h3><span class="topbar-spacer"></span>'
        f'<button class="icon-btn" aria-label="Більше">{icon("more")}</button></div>'
        '<div class="card-pad"><div class="stat-label">Разом у гривні</div>'
        '<div class="stat-value" style="font-size:30px">'
        '<span data-amount="405249.12" data-asset=\'{"type":"fiat","ticker":"UAH","symbol":"₴"}\'></span></div></div></div>'
    )
    return group("Картка з заголовком і діями", body, "ref-stack")


def rows():
    r = lambda cls, ic, title, sub, amt, asset, direction="true": (
        f'<div class="row clickable {cls}"><span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)">{icon(ic, 16)}</span>'
        f'<div class="row-main"><div class="row-title">{title}</div><div class="row-sub">{sub}</div></div>'
        f'<div class="row-amt"><span data-amount="{amt}" data-direction="{direction}" data-asset=\'{asset}\'></span></div></div>'
    )
    uah = '{"type":"fiat","ticker":"UAH","symbol":"₴"}'
    body = ('<div class="card list" style="width:100%">' +
            r("is-hover", "cart", "Сільпо", "Продукти · Mono Black · 21.11.2026", "-810.74", uah) +
            r("", "coin", "Відсотки за депозитом", "Відсотки · Депозит березень", "157.41", uah) +
            r("is-focus", "card", "Переказ на Mono White", "Переказ · 20.11.2026", "-1000", uah, "false") +
            '</div>')
    user = (
        '<div class="card list" style="width:100%">'
        f'<div class="row"><span class="user-av">JD</span><div class="row-main"><div class="row-title">John Doe <span class="pill">Ви</span></div><div class="row-sub mono">john</div></div>'
        '<div class="user-role"><span class="chip chip-sm" style="background:var(--accent-soft);color:var(--accent-2)">Адміністратор</span></div><div class="user-date">з 22.11.2026</div>'
        f'<button class="icon-btn" aria-label="Дії з користувачем john">{icon("more", 18)}</button></div>'
        f'<div class="row"><span class="user-av">ОК</span><div class="row-main"><div class="row-title">Олена К.</div><div class="row-sub mono">olena</div></div>'
        '<div class="user-role"><span class="user-role-plain">Користувач</span></div><div class="user-date">з 28.11.2026</div>'
        f'<button class="icon-btn" aria-label="Дії з користувачем olena">{icon("more", 18)}</button></div></div>'
    )
    actions = (
        '<div class="card card-pad page-stack" style="width:100%"><div class="field"><label for="fa-n">Ім\'я</label><input class="input" id="fa-n" value="John Doe"></div>'
        '<div class="form-actions"><button class="btn btn-primary" type="button">Зберегти</button></div></div>'
    )
    cols = lambda name, login, role, date: (
        f'<div class="row"><div class="row-main"><div class="row-title">{name}</div><div class="row-sub mono">{login}</div></div>'
        f'<div class="user-role"><span class="user-role-plain">{role}</span></div><div class="user-date">{date}</div>'
        f'<button class="icon-btn row-actions" aria-label="Дії з користувачем {login}">{icon("more", 18)}</button></div>'
    )
    wide = ('<div class="ref-scroll"><div class="page page-list" style="width:1000px;padding:0"><div class="list-box"><div class="card list">' +
            cols("John Doe", "john", "Адміністратор", "з 22.11.2026") + cols("Олена К.", "olena", "Користувач", "з 28.11.2026") +
            '</div></div></div></div>')
    stretch = lambda: (
        '<div class="row row-stretch clickable"><div class="row-main user-name">'
        f'<span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)">{icon("cart", 16)}</span>'
        '<div class="user-name-text"><a class="row-title" href="#">Сільпо</a><div class="row-sub">Витрата · Mono Black (A) → Продукти · 14:32</div></div></div>'
        '<div class="row-tags"><span class="tag"><b>owner</b>A</span></div>'
        f'<div class="row-amt row-amt-stack"><span data-amount="-810.74" data-direction="true" data-asset=\'{uah}\'></span></div></div>'
    )
    linked = ('<div class="card list" style="width:100%">' + stretch() + stretch() + '</div>')
    headed = ('<div class="card" style="width:100%"><div class="card-head"><h3>Історія</h3></div><div class="list">' +
              r("is-hover", "cart", "Сільпо", "Продукти · Mono Black · 21.11.2026", "-810.74", uah) +
              r("is-hover", "coin", "Відсотки за депозитом", "Відсотки · Депозит березень", "157.41", uah) +
              '</div><div class="list-more"><button class="btn btn-ghost btn-sm" type="button">Показати ще</button></div></div>')
    linked_wide = ('<div class="ref-scroll"><div class="page page-list" style="width:1000px;padding:0"><div class="list-box"><div class="card list">' +
                   stretch() + stretch() + '</div></div></div></div>')
    return (group("Рядки списку: типово, hover, focus", body, "ref-stack")
            + group("Список під заголовком картки і над «Показати ще»: кутів картки торкаються лише рядки, що стоять до її краю (тут жоден)", headed, "ref-stack")
            + group("Рядок-посилання з тегами: усе посилання за назвою (кнопки тегів поза ним); вузький список: теги другим рядком", linked, "ref-stack")
            + group("Той самий рядок у табличному списку: назва · теги · сума", linked_wide, "ref-stack")
            + group("Табличні рядки (список від 880 px): назва · роль в колонці тегів · дата в колонці залишків", wide, "ref-stack")
            + group("Рядок користувача: ініціали, логін, роль, дата", user, "ref-stack")
            + group("Кнопка форми праворуч", actions, "ref-stack"))


def tree():
    it = lambda depth, ic, name, cls="", amt="", caret=True: (
        f'<div class="tree-item {cls}" style="--depth:{depth}">'
        + (f'<span class="tree-caret">{icon("caret", 14)}</span>' if caret else '<span class="tree-caret"></span>')
        + f'{icon(ic, 16)}<span>{name}</span>'
        + (f'<span data-amount="{amt}" data-asset=\'{{"type":"fiat","ticker":"UAH","symbol":"₴"}}\'></span>' if amt else "")
        + '</div>'
    )
    body = ('<div class="card" style="width:100%"><div class="tree">' +
            it(0, "folder", "Банки", "is-hover") +
            it(1, "folder", "[A] Monobank") +
            it(2, "card", "[A] Mono Black", "selected", "26206.74", False) +
            it(2, "card", "[A] Mono White", "is-hover", "4040", False) +
            it(1, "folder", "[B] Monobank", "collapsed") +
            it(0, "folder", "Фінансова подушка", "drop-target") +
            it(1, "coin", "Депозит березень", "", "30000", False) +
            '</div></div>')
    first = group("У картці: вибрано, hover першого рядка, згорнуто, ціль перетягування", body, "ref-stack")
    row = lambda depth, name, cls="", caret=False, action="": (
        f'<div class="tree-item {cls}" style="--depth:{depth}">'
        + (f'<span class="tree-caret">{icon("caret", 14)}</span>' if caret else '<span class="tree-caret"></span>')
        + f'{icon("folder", 16)}<span class="tree-label">{name}</span>'
        + (f'<button class="icon-btn tree-action" aria-label="Дії з папкою {name}" aria-haspopup="menu" '
           f'aria-expanded="{action}">{icon("more", 16)}</button>' if action else "")
        + '</div>'
    )
    drag = ('<div class="tree" style="width:100%">' +
            row(0, "Банки", "drop-before", True) +
            row(1, "[A] Monobank", "is-hover", True, "false") +
            row(2, "Картки", "", False, "true") +
            row(0, "Депозити", "dragging", True) +
            row(1, "Драбина 2027", "no-drop") +
            row(0, "Архів", "drop-after") +
            '</div>'
            f'<div><span class="tree-ghost">{icon("folder", 16)}Депозити<small>+ 1 папка</small></span></div>')
    second = group("Дії в рядку, вставка перед і після, папка, яку тягнуть, недоступні цілі, «привид»", drag, "ref-stack")
    acc = lambda depth, ic, name, tickers, pill="", cls="": (
        f'<div class="tree-item tree-leaf {cls}" style="--depth:{depth}"><span class="tree-caret"></span><span class="tree-icon">{icon(ic, 16)}</span>'
        f'<span class="tree-body"><span class="tree-name"><a class="tree-label" href="#">{name}</a><span class="tree-meta">'
        + (f'<span class="pill">{pill}</span>' if pill else "")
        + (f'<span class="tree-tickers">{tickers}</span>' if tickers else "")
        + '</span></span></span></div>'
    )
    accounts = ('<div class="tree" style="width:100%">' +
                acc(0, "card", "Mono Black", "UAH · USD") +
                acc(0, "card", "Кредитка Mono", "UAH", "Зобов'язання") +
                acc(0, "cart", "Доставка", "", "В архіві", "is-retired") +
                '</div>')
    third = group("Рахунки: підтримувані активи, тип, у архіві (приглушений рядок)", accounts, "ref-stack")
    a = lambda v: f'<span class="amount">{v}</span>'
    tag = lambda k, v: f'<span class="tag"><b>{k}</b>{v}</span>'
    busy = lambda name, tags, amounts, worth, depth=1: (
        f'<div class="tree-item tree-leaf" style="--depth:{depth}"><span class="tree-caret"></span><span class="tree-icon">{icon("card", 16)}</span>'
        f'<span class="tree-body"><span class="tree-name"><a class="tree-label" href="#">{name}</a></span><span class="tree-details">'
        + (f'<span class="tag-tree-tags">{"".join(tag(k, v) for k, v in tags)}</span>' if tags else "")
        + f'<span class="tree-balance"><span class="tree-balances">{"".join(f'<span class="tree-amt">{a(x)}</span>' for x in amounts)}</span>'
        + f'<span class="tree-worth row-balance">≈ {a(worth)}</span></span>'
        + '</span></span></div>'
    )
    folder = lambda name, total: (
        f'<div class="tree-item" style="--depth:0"><span class="tree-caret">{icon("caret", 14)}</span><span class="tree-icon">{icon("folder", 16)}</span>'
        f'<span class="tree-body"><span class="tree-name"><span class="tree-label">{name}</span></span><span class="tree-details">'
        f'<span class="tree-balance"><span class="tree-worth">{a(total)}</span></span></span></span></div>'
    )
    more = lambda n, shown: (
        f'<span class="tag-overflow is-tabular">{"".join(f'<span class="tag-slot">{tag(k, v)}</span>' for k, v in shown)}'
        f'<button class="tag-more" type="button" aria-label="Ще {n}">+{n}</button></span>'
    )
    tabular = lambda name, shown, n, amounts, worth, depth=1: (
        f'<div class="tree-item tree-leaf" style="--depth:{depth}"><span class="tree-caret"></span><span class="tree-icon">{icon("card", 16)}</span>'
        f'<span class="tree-body"><span class="tree-name"><a class="tree-label" href="#">{name}</a></span><span class="tree-details">'
        f'<span class="tag-tree-tags">{more(n, shown)}</span>'
        + f'<span class="tree-balance"><span class="tree-balances">{"".join(f'<span class="tree-amt">{a(x)}</span>' for x in amounts)}</span>'
        + f'<span class="tree-worth">{a(worth)}</span></span></span></span>'
        f'<button class="icon-btn tree-action" aria-label="Дії з рахунком {name}" aria-haspopup="menu">{icon("more", 16)}</button></div>'
    )
    crowded = ('<div class="tree" style="width:100%">' +
               busy("[A] Mono накопичення", [("bank", "monobank")], ["50 UA4000238968", "50 UA4000238992", "50 UA4000239081"], "156 300,00 ₴") +
               busy("Main (WhiteBit)", [("type", "crypto"), ("exchange", "whitebit")], ["0,01280645 ₿", "1,30628514 ETH", "4,208 SOL", "7,3825 USDT"], "318 450,20 ₴") +
               '</div>')
    fourth = group("Тісні рядки: назва першою, деталі переносяться цілими елементами; на телефоні — під назвою", crowded, "ref-stack")
    wide = ('<div class="ref-scroll"><div class="page page-list" style="width:1000px;padding:0"><div class="card" style="padding: var(--sp-2);"><ws-tree><div class="tree" role="tree">' +
            folder("Банки", "190 540,21 ₴") +
            tabular("Mono Black (A)", [("bank", "monobank"), ("owner", "A")], 1, [], "−6 218,35 ₴") +
            tabular("Mono USD (B)", [("bank", "monobank")], 2, ["1 240,75 $"], "≈ 52 111,50 ₴") +
            tabular("Моно накопичення (A)", [("bank", "monobank")], 1, ["50 UA4000238968", "50 UA4000238992", "50 UA4000239081"], "156 300,00 ₴") +
            '</div></ws-tree></div></div></div>')
    fifth = group("Табличні рядки: список від 880 px, колонки назва · теги · залишки · вартість; «+N» — решта тегів", wide, "ref-stack")
    return first + second + third + fourth + fifth


def tabs():
    t = ('<div class="tabs" style="width:100%"><button class="tab active">Рахунки</button>'
         '<button class="tab">Доходи</button><button class="tab">Витрати</button><button class="tab is-focus">Депозити</button></div>')
    s = '<div class="segmented"><button class="on">Місяць</button><button>Квартал</button><button>Рік</button></div>'
    return group("Вкладки (focus на останній)", t, "ref-stack") + group("Сегменти", s)


def dialog():
    body = (
        '<div class="ref-frame" style="width:100%"><div class="modal" role="dialog" aria-labelledby="dlg">'
        '<div class="modal-head"><h2 id="dlg">Новий рахунок</h2><span style="flex:1"></span>'
        f'<button class="icon-btn" aria-label="Закрити">{icon("x")}</button></div>'
        '<div class="modal-body ref-stack" style="max-width:none">'
        '<div class="field"><label>Назва</label><input class="input" value="Mono Black"></div>'
        '<div class="field"><label>Тип</label><select class="select"><option>Актив</option></select></div></div>'
        '<div class="modal-foot"><span style="flex:1"></span><button class="btn btn-ghost">Скасувати</button>'
        '<button class="btn btn-primary">Створити</button></div></div></div>'
    )
    return group("Діалог: одна основна дія праворуч", body, "ref-stack")


def menu():
    body = (
        '<div class="menu" role="menu">'
        '<div class="menu-label">Рахунок</div>'
        f'<button class="menu-item" role="menuitem">{icon("edit", 16)} Редагувати</button>'
        f'<button class="menu-item is-hover" role="menuitem">{icon("folder", 16)} Перемістити <span class="kbd">M</span></button>'
        '<div class="menu-sep"></div>'
        f'<button class="menu-item danger" role="menuitem">{icon("trash", 16)} Деактивувати</button></div>'
    )
    user = (
        '<div class="menu menu-wide" role="menu">'
        '<div class="menu-user"><span class="menu-user-name">John</span><span class="menu-user-login">john</span></div>'
        '<div class="menu-sep"></div>'
        '<a class="menu-item" role="menuitem" href="#">Профіль</a>'
        '<a class="menu-item" role="menuitem" href="#">Налаштування</a>'
        '<div class="menu-sep"></div>'
        '<button class="menu-item" role="menuitem">Вийти</button>'
        '<div class="menu-sep"></div>'
        '<div class="menu-label">Версія <span class="menu-value">0.3.0-2-ab12cd3</span></div></div>'
    )
    return group("Меню з групою, hover і небезпечною дією", body) + group("Меню користувача: ім'я й логін угорі", user)


def toast():
    t = lambda cls, ic, title, text: (
        f'<div class="toast toast-{cls}"><span class="toast-mark">{icon(ic, 20)}</span>'
        f'<div class="toast-body"><b>{title}</b><span>{text}</span></div></div>'
    )
    body = (t("ok", "check", "Операцію збережено", "Mono Black · −810,74 ₴") +
            t("err", "alert", "Не вдалося зберегти", "Спробуйте ще раз за хвилину") +
            t("info", "info", "Імпорт триває", "Оброблено 120 з 300 операцій"))
    return group("Успіх, помилка, інформація", body, "ref-stack")


def states():
    empty = (f'<div class="card empty" style="width:100%"><div class="empty-mark">{icon("inbox", 24)}</div>'
             '<h3>Ще немає операцій</h3><p>Тут з\'являться витрати, доходи й перекази цього рахунку.</p>'
             f'<button class="btn btn-primary">{icon("plus", 16)} Нова операція</button></div>')
    loading = ('<div class="card list" style="width:100%">' + "".join(
        '<div class="row"><div class="skeleton skeleton-mark"></div>'
        '<div class="row-main"><div class="skeleton skeleton-title"></div>'
        '<div class="skeleton skeleton-sub"></div></div>'
        '<div class="skeleton skeleton-amount"></div></div>' for _ in range(3)) + '</div>')
    error = ('<div class="card error-state" style="width:100%"><h3>Не вдалося завантажити рахунки</h3>'
             '<p>Щось пішло не так. Спробуйте ще раз; якщо не допоможе — повідомте нам цей ідентифікатор.</p>'
             '<p class="request-id">Запит: 7d03d0f9-8915-48cc-95d6-061b16243243</p>'
             '<button class="btn btn-ghost">Спробувати ще раз</button></div>')
    return (group("Порожньо: що це за список і перша дія", empty, "ref-stack") +
            group("Завантаження: скелетон рядків", loading, "ref-stack") +
            group("Помилка: повтор і ідентифікатор запиту", error, "ref-stack"))


def amounts():
    def a(v, asset, direction, caption, per_unit=False):
        flag = ' data-per-unit="true"' if per_unit else ""
        return cell(caption, f'<span data-amount="{v}" data-direction="{direction}"{flag} data-asset=\'{asset}\'></span>')
    uah = '{"type":"fiat","ticker":"UAH","symbol":"₴","scale":2}'
    btc = '{"type":"crypto","ticker":"BTC"}'
    usd = '{"type":"fiat","ticker":"USD","symbol":"$"}'
    body = "".join([
        a("-1234.5", uah, "true", "витрата (напрямок важливий)"),
        a("157.41", uah, "true", "дохід (напрямок важливий)"),
        a("26206.74", uah, "false", "баланс (нейтрально)"),
        a("0.00566289", btc, "false", "крипта без символу → тікер"),
        a("1234567.891", usd, "false", "більше знаків, ніж scale → наведіть"),
        a("0.0835", uah, "false", "сума за одиницю: усі збережені знаки", True),
        a("1.1", uah, "false", "за одиницю: не менше scale валюти", True),
    ])
    note = ('<p class="ref-caption" style="max-width:520px">Формат uk-UA: нерозривний пробіл між тисячами, кома, '
            'знаків після коми = scale активу (fiat 2, crypto 8), далі символ або тікер. Справжній мінус «−». '
            'Колір лише там, де важливий напрямок. Повна точність — при наведенні або фокусі. Сума за одиницю (виплата, купон) — ставка: усі збережені знаки, не менше scale для fiat, нічого не ховається.</p>')
    return group("Приклади", body) + note


def tag_input():
    return TAG_INPUT_BODY


def pic_tile(word, tone, round_=False, size=""):
    cls = "ent-icon" + (" is-round" if round_ else "") + (f" {size}" if size else "")
    return f'<span class="{cls}" role="img" aria-label="{word}" style="background:var(--{tone})"></span>'


def pic_cell(word, tone, selected=False, focus=False):
    state = "true" if selected else "false"
    style = ' style="box-shadow:var(--ring)"' if focus else ""
    return (f'<button type="button" class="pic-cell{" selected" if selected else ""}" role="radio" '
            f'aria-checked="{state}" aria-label="{word}" title="{word}"{style}>{pic_tile(word, tone)}</button>')


def pic_caption(caption, body):
    return f'<div class="ref-cell">{body}<span class="ref-caption">{caption}</span></div>'


def icon_picker():
    none = ('<button type="button" class="pic-cell none" role="radio" aria-checked="false" aria-label="Без іконки" '
            f'title="Без іконки">{icon("search", 20)}</button>')
    upload = ('<button type="button" class="pic-cell upload" aria-label="Завантажити іконку" '
              f'title="Завантажити">{icon("upload", 20)}</button>')
    first = "".join([none, pic_cell("продукти", "pos-soft", True), pic_cell("кафе", "warn-soft"),
                     pic_cell("пальне", "accent-soft", focus=True), upload])
    others = "".join([pic_cell("монобанк", "surface-hi"), pic_cell("приват", "pos-soft"), pic_cell("біткоїн", "warn-soft")])
    panel = (
        '<div class="menu pic-panel" role="dialog" aria-label="Вибір іконки" style="width:100%;box-sizing:border-box">'
        f'<div class="search-box">{icon("search", 16)}<input class="input" placeholder="Пошук за ключовими словами" aria-label="Пошук іконки"></div>'
        '<div class="pic-list" role="radiogroup" aria-label="Іконки">'
        f'<p class="pic-group">Для категорій</p><div class="pic-grid">{first}</div>'
        f'<p class="pic-group">Інші</p><div class="pic-grid">{others}</div></div>'
        '<div class="pic-foot"><span class="pic-foot-note">Вибрано: «продукти» · іконка гаманця</span><span style="flex:1"></span>'
        f'<button type="button" class="btn btn-ghost btn-sm">{icon("edit", 14)}Редагувати</button></div></div>')
    error = ('<div class="pic-error" role="alert">' + icon("alert", 16) +
             '<span>Файл не підходить: PNG, JPEG, WebP, AVIF або SVG до 100 КБ.</span></div>')
    nothing = '<p class="pic-note">Іконок зі словом «xyz» немає. Завантажте свою або змініть пошук.</p>'
    sizes = (pic_caption("20 px · дерево", pic_tile("монобанк", "surface-hi"))
             + pic_caption("30 px · список", pic_tile("квартира", "accent-soft", size="ent-icon-lg"))
             + pic_caption("30 px · актив, круглий", pic_tile("біткоїн", "warn-soft", True, "ent-icon-lg")))
    return (group("Панель: пошук, групи «Для …» та «Інші», «Без іконки», завантаження, вибране, focus", panel, "ref-stack")
            + group("Помилка завантаження над групами; нічого не знайдено", error + nothing, "ref-stack")
            + group("Іконка в рядках: картинка тільки через img; без іконки лишається старий значок", sizes))


def auth_card():
    brand = ('<div class="brand"><span class="brand-mark">' + brand_mark() + '</span>'
             '<span class="brand-name">Wallet<b>State</b></span></div>')
    sign_in = ('<div class="auth-page" style="min-height:0;width:100%">' + brand +
               '<form class="card auth-card"><div><h1>Вхід</h1><p class="auth-lead">Облік особистих фінансів та інвестицій.</p></div>'
               '<div class="field"><label>Ім\'я користувача</label><input class="input" value="john"></div>'
               '<div class="field"><label>Пароль</label><input class="input" type="password" value=""></div>'
               f'<p class="form-error" role="alert">{icon("alert", 16)}Неправильне ім\'я користувача або пароль.</p>'
               '<button class="btn btn-primary btn-lg">Увійти</button></form>'
               '<p class="auth-foot">Ще немає облікового запису? <a href="#">Зареєструватися</a></p></div>')
    join = ('<div class="auth-page" style="min-height:0;width:100%">' + brand +
            '<form class="card auth-card wide"><div><h1>Приєднатися до гаманця</h1><p class="auth-lead">Введіть код, який вам надіслали.</p></div>'
            '<div class="field"><label for="ref-j">Код запрошення</label><input id="ref-j" class="input input-lg code-input" value="K7MP-Q2RT-X9AB" aria-describedby="ref-j-i">'
            f'<p class="field-info" id="ref-j-i" role="status">{icon("info", 16)}Ви вже учасник цього гаманця.</p></div>'
            '<div class="auth-actions"><button class="btn btn-primary btn-lg" type="button">Відкрити гаманець</button><button class="btn btn-ghost btn-lg" type="button">Скасувати</button></div></form>'
            '<div class="auth-foots"><p class="auth-foot">Вас запросили в гаманець? <a href="#">Приєднатися за кодом</a></p>'
            '<p class="auth-foot">Ви увійшли як Марія · <a href="#">Вийти</a></p></div></div>')
    return (group("Картка входу: бренд, форма, помилка форми, посилання під карткою", sign_in, "ref-stack")
            + group("Картка з інформаційним рядком під полем; кілька посилань під карткою", join, "ref-stack"))


def share_parts():
    card = ('<section class="card" style="width:100%"><div class="card-head"><h3>Спільний доступ</h3></div>'
            '<div class="card-pad share-row"><p>Запросіть людину, щоб вести цей гаманець разом. Вона бачитиме й змінюватиме в ньому все: рахунки, операції, імпорт.</p>'
            f'<button type="button" class="btn btn-ghost">{icon("people", 16)}Запросити</button></div></section>')
    dialog = ('<div class="ref-frame" style="width:100%"><div class="modal" role="dialog" aria-labelledby="ref-inv">'
              '<div class="modal-head"><h2 id="ref-inv">Запрошення до гаманця</h2><span style="flex:1"></span>'
              f'<button class="icon-btn" aria-label="Закрити">{icon("x")}</button></div>'
              '<div class="modal-body page-stack"><p class="invite-code" role="group" aria-label="Код запрошення">K7MP-Q2RT-X9AB</p>'
              '<p class="invite-until">Діє до <b>13 грудня, 14:05</b> і спрацює один раз.</p>'
              '<p class="form-note">Надішліть посилання або код зараз: після закриття вікна їх не буде видно.</p></div>'
              f'<div class="modal-foot"><span style="flex:1"></span><button class="btn btn-ghost">{icon("copy", 16)}Скопіювати код</button>'
              f'<button class="btn btn-primary">{icon("link", 16)}Скопіювати посилання</button></div></div></div>')
    inputs = ('<div class="field"><label for="ref-code">Код запрошення</label>'
              '<input id="ref-code" class="input input-lg code-input" value="K7MP-Q2RT-X9AB" placeholder="XXXX-XXXX-XXXX" autocomplete="off"></div>'
              '<div class="field"><label for="ref-code-e">Код запрошення (error)</label>'
              '<input id="ref-code-e" class="input input-lg code-input is-error" value="K7MP-Q2RT-X9AB" aria-invalid="true">'
              '<span class="field-error" role="alert">Термін дії коду минув. Попросіть нове запрошення.</span></div>'
              '<div class="field"><label for="ref-ro">Назва (лише читання)</label>'
              '<input id="ref-ro" class="input" value="Домашній" readonly><div class="field-hint">Назву змінює лише власник гаманця.</div></div>')
    return (group("Картка «Спільний доступ»: пояснення й дія; на телефоні дія на всю ширину під текстом", card, "ref-stack")
            + group("Діалог запрошення: код групами по чотири, дія «Скопіювати посилання» основна", dialog, "ref-stack")
            + group("Поле коду (великі літери, моноширинний шрифт) і поле лише для читання", inputs, "ref-stack"))


def catalogue_parts():
    search = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">'
              '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>')
    close = ('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">'
             '<path d="M6 6l12 12M18 6 6 18"/></svg>')
    lines = [
        '<div class="ref-group"><h3>Панель списку: пошук, фільтри-пігулки</h3><div class="page-stack">',
        f'<div class="toolbar"><div class="search-box">{search}<input class="input" aria-label="Пошук" placeholder="Тікер, назва або ідентифікатор"></div>'
        '<span class="toolbar-spacer"></span><button class="btn btn-soft">Додати</button></div>',
        '<div class="pill-group" role="group" aria-label="Тип"><button class="pill pill-filter" aria-pressed="true">Усі типи</button>'
        '<button class="pill pill-filter" aria-pressed="false">Криптовалюта</button><button class="pill pill-filter" aria-pressed="false">Фонд</button></div>',
        '<div class="card list"><a class="row clickable row-link" href="#"><span class="chip chip-asset" style="background:var(--surface-hi);color:var(--text-2)">UAH</span>'
        '<div class="row-main"><div class="row-title">Українська гривня</div><div class="row-sub"><span class="mono">UAH</span> · Фіатна валюта</div></div>'
        '<span class="pill">Глобальний</span><span class="row-chevron" aria-hidden="true"></span></a>'
        '<div class="row is-archived"><span class="chip chip-asset" style="background:var(--surface-hi);color:var(--text-3)">MAT</span>'
        '<div class="row-main"><div class="row-title">Polygon (старий тікер)</div><div class="row-sub"><span class="mono">MATIC</span> · Криптовалюта</div></div>'
        '<span class="pill">Архівний</span></div></div>',
        '<div class="list-more"><button class="btn btn-ghost">Показати ще</button></div></div></div>',
        '<div class="ref-group"><h3>Деталі: поля в сітці, ідентифікатори тегами</h3><div class="card" style="max-width:760px"><div class="card-pad detail-grid">'
        '<div class="detail-item"><span class="stat-label">Тип</span><span>Нерухомість</span></div>'
        '<div class="detail-item"><span class="stat-label">Символ</span><span class="detail-muted">не вказано</span></div>'
        '<div class="detail-item detail-wide"><span class="stat-label">Ідентифікатори</span><div class="tag-list"><span class="tag"><b>cadastre</b>=8000000000</span></div></div>'
        '</div></div></div>',
        '<div class="ref-group"><h3>Форма: сітка полів і рядки ключ–значення</h3><div class="form-grid" style="max-width:760px">'
        '<div class="field"><label>Тікер</label><input class="input mono" aria-label="Тікер" value="wstETH"></div>'
        '<div class="field"><label>Точність <span class="field-optional">— необов\'язково</span></label><input class="input is-error" aria-label="Точність" value="19">'
        '<span class="field-error">Від 0 до 18 знаків.</span></div>',
        '<fieldset class="pair-rows form-wide"><legend>Ідентифікатори</legend><div class="pair-row">'
        '<input class="input mono" aria-label="Ключ" value="network"><input class="input mono" aria-label="Значення" value="ethereum">'
        f'<button class="icon-btn" type="button" aria-label="Прибрати">{close}</button></div>'
        '<button class="btn btn-ghost btn-sm" type="button">Додати ідентифікатор</button></fieldset></div></div>',
    ]
    return "\n" + "\n".join(lines) + "\n"


def entry_parts():
    return """<div class="ref-group"><h3>Сума з активом, рухи, залишки, реєстр</h3><div class="ref-stack">
<div class="field"><label>Сума</label><div class="amount-field"><input class="amount-input" value="810,74" inputmode="decimal"><div class="segmented" role="radiogroup" aria-label="Актив"><button type="button" class="on" role="radio" aria-checked="true">UAH</button><button type="button" role="radio" aria-checked="false">USD</button></div></div></div>
<div class="field"><label>Сума (помилка)</label><div class="amount-field is-error"><input class="amount-input" value="abc" inputmode="decimal"><div class="segmented" role="radiogroup" aria-label="Актив"><button type="button" class="on" role="radio" aria-checked="true">UAH</button></div></div><span class="field-error">Введіть число, наприклад 810,74.</span></div>
<fieldset class="pair-rows"><legend>Рухи</legend><div class="line-row"><select class="select" aria-label="Рахунок"><option>[B] MonoBank › [B] Mono Black · 7 315,60 ₴</option></select><select class="select" aria-label="Актив"><option>UAH</option></select><input class="input mono" aria-label="Сума" value="−100,00"><select class="select" aria-label="Об'єкт"><option>Без об'єкта</option></select><button class="icon-btn" type="button" aria-label="Прибрати рух"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg></button></div><div class="tag-posting-tags"><div class="tag-input"><input aria-label="Теги" placeholder="Теги"></div></div></fieldset>
<div class="card card-pad"><span class="stat-label">Рухи</span><div class="sum-grid"><span>Bank UAH</span><span class="amount">−91 900,00 ₴</span><span>Конвертація</span><span class="amount">+91 800,00 ₴</span></div></div>
<div class="card" style="padding: var(--sp-2);"><div class="tree" role="tree"><div class="tree-item" role="treeitem" style="--depth: 0;"><span class="tree-caret"></span><span class="tree-body"><span class="tree-name"><a class="tree-label" href="#">Mono Black</a></span><span class="tree-details"><span class="tree-balance"><span class="tree-balances"><span class="tree-amt"><span class="amount">4 189,26 ₴</span></span><span class="tree-amt"><span class="amount">120,00 $</span></span></span></span></span></span></div></div></div>
<div class="card card-pad"><div class="balance-list"><div class="balance-item"><span class="amount stat-value balance-figure">4 189,26 ₴</span><span class="form-note">UAH · Гривня</span></div><div class="balance-item"><span class="amount stat-value balance-figure">120,00 $</span><span class="form-note">USD · Долар США</span></div></div></div>
<div class="card list"><a class="row row-link clickable" href="#"><div class="row-main"><div class="row-title">Сільпо</div><div class="row-sub">26.11 14:32 · Витрата · Продукти</div></div><div class="row-amt row-amt-stack"><span class="amount amt-neg">−810,74 ₴</span><span class="row-balance">залишок <span class="amount">4 189,26 ₴</span></span></div></a><button class="row row-button clickable" aria-expanded="true"><span class="pill">Версія 1</span><div class="row-main"><div class="row-title">Створено</div><div class="row-sub">26.11.2026, 11:06</div></div></button><div class="sum-grid sum-grid-inset"><span>Bank UAH</span><span class="amount">−91 800,00 ₴</span></div></div>
</div></div>"""


def report_parts():
    return """<div class="ref-group"><h3>Підсумок, таблиця періодів, посилання на об'єкт</h3><div class="ref-stack" style="max-width: 720px;">
<div class="card card-pad" style="display: flex; flex-direction: column; gap: var(--sp-3);"><div class="report-stats"><div class="report-stat"><span class="stat-label">Доходи</span><span class="amount stat-value report-figure amt-pos">307,41 ₴</span></div><div class="report-stat"><span class="stat-label">Витрати</span><span class="amount stat-value report-figure">10,00 ₴</span></div><div class="report-stat report-stat-result"><span class="stat-label">Результат</span><span class="amount stat-value report-figure amt-pos">+297,41 ₴</span></div></div></div>
<div class="card"><div class="card-head"><div class="card-head-main"><h2>За місяцями</h2><span class="form-note">Доходи й витрати за категоріями, UAH</span></div></div><div class="report-table-wrap"><table class="report-table"><thead><tr><th scope="col">Місяць</th><th scope="col">Відсотки</th><th scope="col">Комісії</th><th scope="col">Результат</th></tr></thead><tbody><tr><th scope="row">Січень</th><td><span class="amount amt-pos">150,00 ₴</span></td><td><span class="amt-muted">—</span></td><td><span class="amount amt-pos">+150,00 ₴</span></td></tr><tr><th scope="row">Лютий</th><td><span class="amount amt-pos">157,41 ₴</span></td><td><span class="amount">10,00 ₴</span></td><td><span class="amount amt-pos">+147,41 ₴</span></td></tr></tbody><tfoot><tr><th scope="row">Разом</th><td><span class="amount amt-pos">307,41 ₴</span></td><td><span class="amount">10,00 ₴</span></td><td><span class="amount amt-pos">+297,41 ₴</span></td></tr></tfoot></table></div></div>
<div class="card"><div class="report-table-wrap"><table class="report-table report-table-records"><thead><tr><th scope="col">Дата</th><th scope="col">Актив</th><th scope="col" class="num">Ціна</th><th scope="col">Джерело</th></tr></thead><tbody><tr><th scope="row">27.11.2026 09:00</th><td class="mono">UAH</td><td class="num"><span class="amount">1 $ = 41,52 ₴</span></td><td><span class="pill">ринкова</span></td></tr><tr><th scope="row">20.11.2026 12:00</th><td class="mono">UAH</td><td class="num"><span class="amount">1 $ = 41,00 ₴</span></td><td><span class="pill pill-pos">ручна</span></td></tr></tbody></table></div></div>
<div class="card"><p class="form-note report-empty">За цей період об'єкт мав лише доходи й витрати.</p></div>
<div class="card list"><div class="row"><div class="row-main"><a class="row-title" href="#">Mono White</a><div class="row-sub"><span>Рахунок</span><a class="pill pill-accent pill-link" href="#">ОВДП 238992</a></div></div><div class="row-amt"><span class="amount amt-neg">−31 971,00 ₴</span></div></div></div>
<div class="line-row"><select class="select" aria-label="Рахунок"><option>Mono White</option></select><select class="select" aria-label="Актив"><option>UAH</option></select><input class="input mono" aria-label="Сума" value="−100,00"><select class="select" aria-label="Об'єкт"><option>Без об'єкта</option></select><button class="icon-btn" type="button" aria-label="Прибрати рух"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg></button></div>
</div></div>"""


def totals_parts():
    def lines(items, cls=""):
        return f'<div class="totals-lines">{"".join(items)}</div>'

    def sum_of(value, link):
        if value.startswith("0,00"):
            return f'<span class="amount amt-muted">{value}</span>'
        a = f'<span class="amount">{value}</span>'
        return f'<a class="totals-sum" href="#">{a}</a>' if link else a

    def total(now, was, diff, link):
        return f'<span>{sum_of(now, link)}</span><span class="totals-note">було {was} · {diff}</span>'

    def row(name, values, depth=0, folder=None, retired=False):
        caret = (f'<button class="totals-caret" type="button" aria-expanded="{"true" if folder == "open" else "false"}" aria-label="{"Згорнути" if folder == "open" else "Розгорнути"} {name}">{icon("caret", 14)}</button>'
                 if folder else '<span class="totals-caret"></span>')
        mark = f'<span class="totals-icon{" is-folder" if folder else ""}">{icon("folder" if folder else "cart", 15)}</span>'
        pill = '<span class="pill">архів</span>' if retired else ""
        before = lines([f"<span>{sum_of(w, not folder)}</span>" for _, w, _ in values])
        return (f'<tr{" class=\"is-folder\"" if folder else ""}><th scope="row"><div class="totals-name" style="--depth: {depth}">{caret}{mark}<span>{name}</span>{pill}</div></th>'
                f'<td class="num">{lines([total(*v, not folder) for v in values])}</td><td class="num totals-before">{before}</td>'
                f'<td class="num totals-diff">{lines([f"<span>{d}</span>" for _, _, d in values])}</td></tr>')

    bar = ('<div class="totals-bar"><p class="totals-dates"><b>1–13 грудня 2026</b> порівняно з 1–13 листопада 2026</p>'
           '<div class="totals-compare"><label>Порівняти з<select class="select"><option>Свої дати</option></select></label>'
           '<input class="input" type="date" aria-label="Порівняти з дати" value="2026-11-01"><span>–</span><input class="input" type="date" aria-label="Порівняти до дати" value="2026-11-13"></div></div>')

    def figure(label, now, was, cls="", result=False):
        return (f'<td class="num{" is-result" if result else ""}"><span class="totals-label">{label}</span><div class="totals-figure">'
                f'<span class="amount{cls}">{now}</span><span class="totals-was">було {was}</span></div></td>')
    summary = ('<section class="card totals-card"><h2>Підсумок</h2><table class="totals-table totals-summary is-compared"><thead><tr><th scope="col">Валюта</th><th scope="col" class="num">Доходи</th>'
               '<th scope="col" class="num">Витрати</th><th scope="col" class="num">Результат</th></tr></thead><tbody>'
               '<tr><th scope="row" class="mono">UAH</th>' + figure("Доходи", "78 312,40 ₴", "82 437,10 ₴") + figure("Витрати", "53 639,50 ₴", "26 053,40 ₴")
               + figure("Результат", "+24 672,90 ₴", "+56 383,70 ₴", " amt-pos", True) + '</tr>'
               '<tr><th scope="row" class="mono">EUR</th>' + figure("Доходи", "0,00 €", "0,00 €") + figure("Витрати", "120,00 €", "0,00 €")
               + figure("Результат", "−120,00 €", "0,00 €", " amt-neg", True) + '</tr></tbody></table></section>')
    table = ('<section class="card totals-card"><h2>Витрати</h2><table class="totals-table is-compared"><thead><tr><th scope="col">Категорія</th><th scope="col" class="num">1–13 грудня</th>'
             '<th scope="col" class="num totals-before">1–13 листопада</th><th scope="col" class="num totals-diff">Різниця</th></tr></thead><tbody>'
             + row("Їжа", [("12 630,50 ₴", "10 610,00 ₴", "+19 %")], folder="open")
             + row("Продукти", [("9 480,50 ₴", "8 210,00 ₴", "+15 %")], depth=1)
             + row("Здоров'я", [("1 860,00 ₴", "2 900,00 ₴", "−36 %")], folder="closed")
             + row("Подорожі", [("3 000,00 ₴", "1 200,00 ₴", "+150 %"), ("120,00 €", "0,00 €", "—")])
             + row("Спортзал", [("0,00 ₴", "800,00 ₴", "−100 %")], retired=True)
             + '</tbody><tfoot><tr><th scope="row">Разом</th><td class="num">' + lines([total("17 490,50 ₴", "15 510,00 ₴", "+13 %", False), total("120,00 €", "0,00 €", "—", False)])
             + '</td><td class="num totals-before">' + lines(['<span class="amount">15 510,00 ₴</span>', '<span class="amount">0,00 €</span>'])
             + '</td><td class="num totals-diff">' + lines(["<span>+13 %</span>", "<span>—</span>"]) + '</td></tr></tfoot></table></section>')
    grouping = ('<div class="totals-group"><div class="segmented" role="radiogroup" aria-label="Групувати за"><button type="button" role="radio" aria-checked="false">Категорії</button>'
                '<button type="button" role="radio" aria-checked="true" class="on">Рахунки</button><button type="button" role="radio" aria-checked="false">Об\'єкти</button></div>'
                '<button class="btn btn-ghost btn-sm" type="button">Згорнути все</button><p class="form-note">Сума належить рахунку, з якого її сплачено або на який вона надійшла.</p></div>')
    clock = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
    past = (f'<div class="past-date" role="status">{clock}<p><b>Станом на 30.11.2026.</b> Баланси й ціни на кінець цього дня, назви й папки теперішні.</p>'
            '<button class="btn btn-soft btn-sm" type="button">Повернутися до сьогодні</button></div>'
            '<label class="date-field">Станом на<input class="input" type="date" value="2026-11-30"></label>')
    wide = 'ref-stack" style="max-width: 860px'
    return (group("Вибір порівняння й дати обох періодів", bar, wide) + group("Підсумок за активами", summary, wide)
            + group("Групування таблиць, згортання папок і примітка, чия це сума", grouping, wide)
            + group("Екран на минулу дату: смуга й поле дати", past, wide)
            + group("Дерево категорій із сумами · кілька активів, згорнута папка, архівна категорія", table, wide))


TAG_INPUT_BODY = """<div class="ref-group"><h3>Ключ · підказки ключів</h3><div class="ref-stack"><div class="field" style="width:100%"><label>Теги рахунку</label><div class="tag-input is-focus"><span class="tag"><b>bank</b>mono<button class="tag-remove" aria-label="Прибрати">×</button></span><input value="ty" aria-label="Новий тег" aria-expanded="true"></div><div class="menu tag-suggest" role="listbox" aria-label="Ключі тегів"><div class="menu-label">Ключі в рахунках</div><button class="menu-item is-hover" role="option"><span><b>type</b>=…</span><span class="tag-suggest-hint">crypto, card, cash</span></button><button class="menu-item" role="option"><span><b>currency</b>=…</span><span class="tag-suggest-hint">uah, usd, eur</span></button><button class="menu-item" role="option" aria-disabled="true"><span><b>bank</b>=…</span><span class="tag-suggest-hint">уже є на рахунку</span></button></div><span class="field-hint">Формат ключ=значення; Enter додає, Backspace прибирає останній</span></div></div><p class="tag-caption">Ключі, що містять набране; ключі, яких ще немає на рахунку, — першими. Ключ, уже доданий до рахунку, сірий і внизу. Вибір підставляє «=».</p><div class="ref-group" style="margin: var(--sp-4) 0 0"><h3>Значення · після «=»</h3><div class="ref-stack"><div class="field" style="width:100%"><label>Теги · значення</label><div class="tag-input is-focus"><span class="tag"><b>bank</b>mono<button class="tag-remove" aria-label="Прибрати">×</button></span><input value="type=cr" aria-label="Новий тег" aria-expanded="true"></div><div class="menu tag-suggest" role="listbox" aria-label="Значення ключа type"><div class="menu-label">Значення type</div><button class="menu-item is-hover" role="option"><span class="tag-value">crypto</span><span class="tag-suggest-hint">19 рахунків</span></button><button class="menu-item" role="option"><span class="tag-value">card</span><span class="tag-suggest-hint">41 рахунок</span></button><button class="menu-item" role="option"><span class="tag-value">cash</span><span class="tag-suggest-hint">3 рахунки</span></button></div><span class="field-hint">Після «=» — значення ключа з кількістю рахунків; Enter додає тег</span></div></div><p class="tag-caption">Значення беруться з уже вжитих у гаманці; кількість показує, скільки рахунків має таке значення.</p></div></div>"""


TAG_FILTER_BODY = """<div class="ref-group"><h3>Закрито · кнопка фільтра (активний фільтр показує «Активні фільтри» під панеллю)</h3><div class="ref-stack"><div class="tag-filter-bar"><button class="btn btn-soft btn-sm" aria-expanded="false"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 12V4h8l9 9-8 8z"></path><circle cx="7.5" cy="8" r="1.2"></circle></svg>Тег</button></div></div></div><div class="ref-group"><h3>Відкрито · поповер</h3><div class="ref-stack" style="max-width: 360px"><div class="tag-filter-bar"><button class="btn btn-soft btn-sm" aria-expanded="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 12V4h8l9 9-8 8z"></path><circle cx="7.5" cy="8" r="1.2"></circle></svg>Тег</button><div class="menu tag-filter-pop tag-filter-pop-static" role="dialog" aria-label="Фільтр за тегом"><div class="field"><label>Ключ</label><input class="input" value="trip"></div><div role="listbox" aria-label="Значення ключа trip" style="display: flex; flex-direction: column;"><div class="menu-label">Значення</div><button class="menu-item" role="option">Будь-яке</button><button class="menu-item is-hover" role="option" aria-selected="true"><span class="tag-value">lviv</span></button><button class="menu-item" role="option"><span class="tag-value">odesa</span></button><button class="menu-item" role="option"><span class="tag-value">japan-2026</span></button></div></div></div></div></div><div class="ref-group"><h3>Тегів ще немає</h3><div class="ref-stack"><div class="tag-filter-bar"><button class="btn btn-soft btn-sm" aria-expanded="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 12V4h8l9 9-8 8z"></path><circle cx="7.5" cy="8" r="1.2"></circle></svg>Тег</button></div><div class="menu" role="status" style="position: static; padding: 12px; font-size: 13px; color: var(--text-3); min-width: 0; width: 260px;">У гаманці ще немає тегів. Додайте їх у рахунках, об'єктах чи операціях.</div></div></div><div class="ref-group"><h3>У застосунку · поповер і аркуш</h3><p class="tag-caption"><code>.tag-filter-pop-overlay</code> — поповер у шарі CDK (статичний, 340px); <code>.tag-sheet-docked</code> — аркуш у діалозі, притиснутому до низу екрана (див. tags/mockup/phone-dark.html).</p></div>"""


DEPOSIT_PARTS_BODY = """<div class="ref-group"><h3>Вкладки з лічильником</h3><div class="ref-stack" style="max-width: 520px"><div class="tabs" role="tablist" aria-label="Розділи"><button class="tab" role="tab" aria-selected="false"> Об'єкти</button><button class="tab active" role="tab" aria-selected="true"> Депозити <span class="pill pill-accent">2</span> </button></div></div></div><div class="ref-group"><h3>Підсумок умов</h3><div class="ref-stack" style="max-width: 720px"><section class="card card-pad detail-grid detail-grid-4" aria-label="Умови депозиту"><div class="detail-item"><span class="stat-label">Ставка</span><span class="amount stat-value report-figure">14 %</span><span class="detail-sub">з 6 бер 2026 · факт./365</span></div><div class="detail-item"><span class="stat-label">Строк</span><span class="detail-value">12 міс., пролонгується</span><span class="detail-sub">погашення 6 бер 2027</span></div><div class="detail-item"><span class="stat-label">Відсотки</span><span class="detail-value">Щомісяця, капіталізація</span><span class="detail-sub">категорія «Відсотки»</span></div><div class="detail-item"><span class="stat-label">Податки</span><span class="detail-value">23 %</span><span class="detail-sub">ПДФО 18 % · військовий збір 5 %</span></div></section></div></div><div class="ref-group"><h3>Строк, рядки ставок і податків, кнопка «Прибрати»</h3><div class="ref-stack" style="max-width: 560px"><div class="form-grid-3"><div class="field"><label for="d-o">Відкрито</label><input class="input" id="d-o" type="date" value="2026-03-06" /></div><div class="field"><label for="d-t">Строк</label><div class="term-field"><input class="input" id="d-t" value="12" inputmode="numeric" /><select class="select" aria-label="Одиниця строку"> <option>місяців</option> </select></div></div> <label class="row-check"><input type="checkbox" checked /> Пролонгується автоматично</label></div><fieldset class="pair-rows"><legend>Ставка</legend><div class="rate-row grid-head" aria-hidden="true"><span>Діє з</span><span>Ставка, % річних</span><span></span></div><div class="rate-row"><input class="input" aria-label="Діє з" type="date" value="2026-03-06" /><input class="input" aria-label="Ставка" value="14" /><button class="icon-btn" type="button" aria-label="Прибрати ставку"> × </button></div> <button class="btn btn-ghost btn-sm" type="button"> + Нова ставка </button></fieldset><fieldset class="pair-rows"><legend>Утримані податки</legend><div class="tax-row grid-head" aria-hidden="true"><span>Назва</span><span>Ставка, %</span><span>Категорія витрат</span><span></span></div><div class="tax-row"><input class="input" aria-label="Назва податку" value="ПДФО" /><input class="input" aria-label="Ставка податку" value="18" /><select class="select" aria-label="Категорія податку"> <option>Податки · ПДФО</option></select><button class="icon-btn" type="button" aria-label="Прибрати податок"> × </button></div></fieldset> <button class="btn btn-ghost btn-neg" type="button"> Прибрати умови </button></div></div><div class="ref-group"><h3>Рядки виплат фонду (дата реєстру, дата виплати, на одиницю, валюта)</h3><div class="ref-stack" style="max-width: 640px"><fieldset class="pair-rows"><legend>Оголошені виплати</legend><div class="dist-row grid-head" aria-hidden="true"><span>Дата реєстру</span><span>Дата виплати</span><span>На одиницю</span><span>Валюта</span><span></span></div><div class="dist-row"><input class="input" type="date" aria-label="Виплата 1: дата реєстру" value="2026-05-31" /><input class="input" type="date" aria-label="Виплата 1: дата виплати" value="2026-06-20" /><input class="input mono" aria-label="Виплата 1: на одиницю" value="1,10" /><select class="select" aria-label="Виплата 1: валюта"> <option>UAH</option></select><button class="icon-btn" type="button" aria-label="Прибрати виплату 1"> × </button></div> <button class="btn btn-ghost btn-sm" type="button"> + Нова виплата </button></fieldset></div></div><div class="ref-group"><h3>Графік нарахувань</h3><div class="ref-stack" style="max-width: 760px"><div class="card"><div class="card-head"><div class="card-head-main"><h2>Графік нарахувань</h2> <span class="form-note">Поточний строк · 6 бер 2026 – 6 бер 2027 · UAH</span></div></div><div class="report-table-wrap"><table class="report-table"><thead><tr><th scope="col">Період</th><th scope="col">Нараховано</th><th scope="col">ПДФО</th><th scope="col">На депозит</th><th scope="col">Статус</th></tr></thead><tbody><tr><th scope="row">6 жов – 6 лис</th><td><span class="amount">144,90</span></td><td><span class="amount">26,08</span></td><td><span class="amount amt-pos">+111,57</span></td><td> <button class="btn btn-soft btn-sm" type="button"> Записати </button></td></tr><tr class="is-forecast"><th scope="row">6 лис – 6 гру</th><td><span class="amount amt-muted">141,62</span></td><td><span class="amount amt-muted">25,49</span></td><td><span class="amount amt-muted">+109,05</span></td><td><span class="sched-status">прогноз</span></td></tr><tr><th scope="row">6 вер – 6 жов</th><td><span class="amount">140,38</span></td><td><span class="amount">25,27</span></td><td><span class="amount">+108,09</span></td><td> <a class="pill pill-pos pill-link" href="#">записано ›</a></td></tr></tbody></table></div></div></div></div><div class="ref-group"><h3>Рядок «До запису» і дата погашення</h3><div class="ref-stack" style="max-width: 720px"><div class="card"><div class="row-line-pad"><div class="row-line"><div class="row-main"><a class="row-title" href="#">Депозит Mono березень</a><div class="row-sub">6 жов – 6 лис 2026 · 14 % · капіталізація</div></div><div class="row-amt-stack"><span class="amount amt-pos">+109,87 ₴</span><span class="row-sub">142,68 мінус податки 32,81</span></div> <button class="btn btn-soft" type="button">Записати</button></div><div class="row-line"><span class="chip chip-sm chip-date">6 гру</span><a class="row-main" href="#">Депозит Mono грудень</a><span class="row-sub">пролонгується на 12 міс.</span></div></div></div></div></div><div class="ref-group"><h3>Картка періоду до запису (телефон), сума в діалозі запису</h3><div class="ref-stack" style="max-width: 420px"><div class="card card-pad card-due page-stack"><div class="toolbar"><span class="row-title toolbar-spacer">6 жов – 6 лис</span><span class="amount amt-pos">+111,57 ₴</span></div> <span class="form-note">144,90 мінус ПДФО 26,08 і військовий збір 7,25</span><button class="btn btn-primary" type="button">Записати</button></div><div class="net-box"><span class="form-note">На рахунок «Mono депозит березень»</span><span class="amount amt-pos net-figure">+111,57 ₴</span></div></div></div>"""


def tag_filter():
    x = icon("x", 14)
    toolbar = ('<div class="ref-stack" style="max-width:none;width:100%"><div class="toolbar"><div class="toolbar-filters">'
               '<button class="btn btn-soft btn-sm">Тег</button><label class="row-check"><input type="checkbox"> Показати архівні</label></div>'
               '<div class="toolbar-actions"><button class="btn btn-ghost btn-sm">Нова папка</button><button class="btn btn-primary btn-sm">Новий рахунок</button></div></div>'
               f'<div class="active-filters" role="group" aria-label="Активні фільтри"><span class="filter-chip">Тег: <span class="tag-value">owner=A</span>'
               f'<button type="button" aria-label="Прибрати фільтр Тег: owner=A">{x}</button></span></div></div>')
    two = ('<div class="active-filters" role="group" aria-label="Активні фільтри">'
           f'<span class="filter-chip">Тег: <span class="tag-value">owner=A</span><button type="button" aria-label="Прибрати фільтр Тег: owner=A">{x}</button></span>'
           f'<span class="filter-chip">Тег: <span class="tag-value">bank=monobank</span><button type="button" aria-label="Прибрати фільтр Тег: bank=monobank">{x}</button></span>'
           '<button class="btn btn-ghost btn-sm" type="button">Скинути все</button></div>')
    return (TAG_FILTER_BODY + group("Панель списку: фільтри на початку, дії в кінці; під нею активні фільтри", toolbar, "ref-stack")
            + group("Два фільтри: «Скинути все»", two, "ref-stack"))


def filter_panel():
    caret = icon("caret", 14)
    box = lambda on: (f'<span class="checkbox on">{icon("check", 12)}</span>' if on else '<span class="checkbox"></span>')

    def row(label, on=False, depth=0, cls="", disabled=False, tail=""):
        c = ("check-row " + cls).strip()
        return (f'<label class="{c}" style="--depth:{depth}"><input type="checkbox" class="visually-hidden"'
                f'{" checked" if on else ""}{" disabled" if disabled else ""}>{box(on)}<span>{label}</span>{tail}</label>')

    def head(title, count=None, open_=True):
        badge = f'<span class="filter-count">{count}</span>' if count else ""
        return (f'<button class="filter-section-head" type="button" aria-expanded="{"true" if open_ else "false"}">'
                f'<span>{title}</span>{badge}{caret}</button>')

    def section(title, body="", count=None, open_=True, first=False):
        style = ' style="border-top:0"' if first else ""
        inner = f'<div class="filter-section-body">{body}</div>' if open_ else ""
        return f'<div class="filter-section"{style}>{head(title, count, open_)}{inner}</div>'

    search = lambda label: (f'<div class="search-box">{icon("search", 16)}<input class="input" aria-label="{label}" placeholder="{label}"></div>')
    periods = ["Сьогодні", "Цей тиждень", "Цей місяць", "Минулий місяць", "30 днів", "Цей рік", "Минулий рік", "Свій період"]

    def period(on, custom=False):
        opts = "".join(f'<button class="period-opt" type="button" aria-pressed="{"true" if p == on else "false"}">{p}</button>' for p in periods)
        dates = ('<div class="period-dates"><div class="field"><label class="form-note">Від</label><input class="input" type="date" value="2026-11-01"></div>'
                 '<div class="field"><label class="form-note">До</label><input class="input" type="date" value="2026-11-30"></div></div>') if custom else ""
        return f'<div class="period-choice" role="group" aria-label="Період">{opts}</div>{dates}'

    accounts = (row("[A] MonoBank", True, 0, "is-folder")
                + "".join(row(n, True, 1, "is-inherited", True) for n in ["Mono Black (A)", "Mono White (A)", "Mono USD (A)"])
                + row("[B] MonoBank", False, 0, "is-folder") + row("ПриватБанк", False, 0, "is-folder")
                + row("Готівка (A)") + row("Privat Універсальна (B)", False, 0, "is-retired", False, '<span class="muted">архів</span>'))
    categories = ('<p class="check-group">Витрати</p>' + row("Продукти") + row("Електроніка", True) + row("Дім", False, 0, "is-folder")
                  + row("Комунальні", False, 1) + '<p class="check-group">Доходи</p>' + row("Зарплата"))
    kinds = "".join(row(k, i in (0, 2)) for i, k in enumerate(["Витрата", "Дохід", "Переказ", "Обмін", "Відкриття", "Інше"]))
    chip = lambda t: (f'<span class="filter-chip"><span class="tag-value">{t}</span><button type="button" aria-label="Прибрати тег {t}">{icon("x", 14)}</button></span>')
    tags = (f'<div class="filter-chosen">{chip("trip=lviv")}{chip("owner=A")}</div>'
            '<button class="btn btn-soft btn-sm" type="button" aria-expanded="true">' + icon("plus", 15) + 'Додати тег</button>'
            '<div class="menu tag-filter-pop tag-filter-pop-inline" role="group" aria-label="Тег для додавання"><div class="field"><label>Ключ</label><input class="input" value="trip"></div>'
            '<div role="listbox" aria-label="Значення ключа trip" style="display: flex; flex-direction: column;"><div class="menu-label">Значення</div>'
            '<button class="menu-item" role="option">Будь-яке</button><button class="menu-item is-hover" role="option" aria-selected="true"><span class="tag-value">lviv</span></button>'
            '<button class="menu-item" role="option"><span class="tag-value">odesa</span></button></div></div>')
    amount = ('<div class="amount-range"><div class="field"><label class="form-note">від</label><input class="input mono" value="1 000"></div>'
              '<div class="field"><label class="form-note">до</label><input class="input mono" value="5 000"></div></div>')
    panel_head = '<div class="filter-panel-head"><h2>Фільтри</h2><button class="btn btn-ghost btn-sm" type="button">Скинути</button></div>'
    panel = lambda inner, extra="": f'<aside class="filter-panel" aria-label="Фільтри" {extra}>{inner}</aside>'

    column = panel(panel_head + f'<div class="filter-panel-search">{search("Пошук в описі")}</div>'
                   + section("Період", period("Цей рік"), 1) + section("Тип", open_=False)
                   + section("Рахунки", search("Пошук рахунку") + f'<div class="check-tree">{accounts}</div>', 1)
                   + section("Категорії", f'<div class="check-tree">{categories}</div>', 1)
                   + section("Активи", open_=False) + section("Теги", open_=False) + section("Сума", open_=False))
    states = "".join(f'<div style="width:304px">{p}</div>' for p in [
        panel(section("Період", period("Свій період", True), 1, first=True)),
        panel(section("Тип", f'<div class="check-tree">{kinds}</div>', 2, first=True)),
        panel(section("Теги", tags, 2, first=True)),
        panel(section("Сума", amount, 1, first=True) + section("Активи", open_=False)),
    ])
    badge = lambda n: f'<span class="filters-badge">{n}</span>' if n else ""
    btn = lambda n: f'<button class="btn btn-soft filters-btn" type="button" aria-haspopup="dialog">{icon("filters", 16)}Фільтри{badge(n)}</button>'
    toolbar = f'<div class="toolbar"><div class="toolbar-filters">{btn(0)}{btn(3)}</div></div>'

    sheet_head = ('<div class="filter-panel-head"><h2>Фільтри</h2><span class="topbar-spacer"></span>'
                  '<button class="btn btn-ghost btn-sm" type="button">Скинути</button>')
    body = (f'<div class="filter-sheet-scroll">{panel(f"""<div class="filter-panel-search">{search("Пошук в описі")}</div>""" + section("Період", period("Цей місяць"), 1) + section("Тип", open_=False) + section("Рахунки", open_=False) + section("Категорії", open_=False))}</div>')
    side = (f'<div class="filter-scrim"></div><div class="filter-sheet filter-sheet-side" role="dialog" aria-modal="true" aria-label="Фільтри" style="position:absolute;top:0;bottom:0;left:0;z-index:31">'
            f'{sheet_head}<button class="icon-btn" type="button" aria-label="Закрити">{icon("x")}</button></div>{body}'
            '<div class="filter-sheet-foot"><button class="btn btn-primary" type="button">Готово</button></div></div>')
    bottom = ('<div class="filter-scrim"></div><div class="filter-sheet filter-sheet-bottom" role="dialog" aria-modal="true" aria-label="Фільтри" style="position:absolute;left:0;bottom:0;z-index:31;--sheet-max:90%">'
              f'<span class="sheet-grab"></span>{sheet_head}</div>{body}'
              '<div class="filter-sheet-foot"><button class="btn btn-primary btn-lg" type="button">Готово</button></div></div>')
    frame = lambda w, h, inner: f'<div class="ref-scroll"><div style="position:relative;overflow:hidden;width:{w}px;height:{h}px;border:1px dashed var(--border-hi);border-radius:var(--r-md);background:var(--bg)">{inner}</div></div>'
    return (group("Колонка фільтрів (272 px, від сторінки 1176 px)", f'<div style="width:272px">{column}</div>', "ref-row")
            + group("Секції в станах: свій період, тип, теги, сума; згорнуті з лічильником", states, "ref-row")
            + group("«Фільтри» у панелі списку: без значень і з лічильником", toolbar, "ref-stack")
            + group("Бічна шторка від 768 px: 360 px від початкового краю над затемненням", frame(560, 640, side), "ref-stack")
            + group("Нижня шторка на телефоні: до 90 % висоти, «Готово» внизу", frame(390, 640, bottom), "ref-stack"))


def deposit_parts():
    return DEPOSIT_PARTS_BODY


UNSORTED_PARTS_BODY = """<div class="ref-group"><h3>Сальдо «Нерозібраного» над чергою: суми за активами й пояснення знака</h3><div class="ref-stack" style="max-width:none"><div class="card card-pad un-sum"><h2 class="stat-label">Сальдо рахунку «Нерозібране»</h2><span class="amount">31 396,00 ₴</span><span class="amount">50,00 $</span><p class="form-note un-sum-note">Плюс — гроші вийшли, але ще невідомо куди; мінус — прийшли невідомо звідки.</p></div></div></div><div class="ref-group"><h3>Запропонована пара: вихідна половина, стрілка, вхідна; «Не пара» й «Об'єднати». Друга пара тієї ж операції має примітку «2 варіанти». На вузькій сторінці половини стоять одна під одною, кнопки на всю ширину</h3><div class="ref-stack" style="max-width:none"><div class="card"><div class="un-pair"><div class="un-half"><div class="row-main"><a class="row-title" href="#">Mono Black</a><div class="un-line">14 груд., 13:05 · Між своїми рахунками</div></div><span class="amount amt-neg">−500,00 ₴</span></div><span class="un-arrow"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span><div class="un-half"><div class="row-main"><a class="row-title" href="#">Mono White</a><div class="un-line">14 груд., 13:06 · З чорної картки</div></div><span class="amount amt-pos">+500,00 ₴</span></div><div class="un-acts"><button class="btn btn-ghost btn-sm" type="button">Не пара</button><button class="btn btn-soft btn-sm" type="button">Об'єднати</button></div></div><div class="un-pair"><div class="un-half"><div class="row-main"><a class="row-title" href="#">Mono Black</a><div class="un-line">14 груд., 13:05 · Між своїми рахунками</div></div><span class="amount amt-neg">−500,00 ₴</span></div><span class="un-arrow"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span><div class="un-half"><div class="row-main"><a class="row-title" href="#">Mono White</a><div class="un-line">14 груд., 13:06 · З чорної картки</div></div><span class="amount amt-pos">+500,00 ₴</span></div><div class="un-acts"><button class="btn btn-ghost btn-sm" type="button">Не пара</button><button class="btn btn-soft btn-sm" type="button">Об'єднати</button></div><div class="un-note"><span class="pill pill-warn">2 варіанти</span><span>Операція «Між своїми рахунками» підходить до двох зарахувань. Об'єднайте правильну пару, друга зникне.</span></div></div></div></div></div><div class="ref-group"><h3>Панель вибору над чергою: названий майбутній переказ, або причина, чому це не пара (тоді «Об'єднати» вимкнено)</h3><div class="ref-stack" style="max-width:none"><div class="card un-bar"><div class="un-sel"><b>Вибрано 2</b><span class="un-why">Переказ Mono Black → Готівка, 3 000,00 ₴</span><button class="btn btn-ghost btn-sm" type="button">Скасувати вибір</button><button class="btn btn-primary btn-sm" type="button">Об'єднати</button></div></div><div class="card un-bar"><div class="un-sel"><b>Вибрано 2</b><span class="un-why">Суми не збігаються: −640,00 ₴ і +1 200,00 ₴</span><button class="btn btn-ghost btn-sm" type="button">Скасувати вибір</button><button class="btn btn-primary btn-sm" type="button" disabled>Об'єднати</button></div></div></div></div><div class="ref-group"><h3>Рядок черги: звичайний, вибраний і з вимкненим прапорцем, коли вибрано дві</h3><div class="ref-stack" style="max-width:none"><div class="card list"><div class="row un-row"><label class="row-check"><input type="checkbox" class="visually-hidden" aria-label="Вибрати: Купівля ОВДП"><span class="checkbox"></span></label><span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg></span><div class="row-main"><a class="row-title" href="#">Купівля ОВДП</a><div class="row-sub">Mono White · 10:05</div></div><div class="row-amt"><span class="amount amt-neg">−31 956,00 ₴</span></div><button class="btn btn-ghost btn-sm un-do" type="button">Завершити</button></div><div class="row un-row is-on"><label class="row-check"><input type="checkbox" class="visually-hidden" aria-label="Вибрати: Переказ на картку ·· 4417" checked><span class="checkbox on"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></span></label><span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg></span><div class="row-main"><a class="row-title" href="#">Переказ на картку ·· 4417</a><div class="row-sub">Mono Black · 09:40</div></div><div class="row-amt"><span class="amount amt-neg">−640,00 ₴</span></div><button class="btn btn-ghost btn-sm un-do" type="button">Завершити</button></div><div class="row un-row"><label class="row-check"><input type="checkbox" class="visually-hidden" aria-label="Вибрати: З чорної картки" disabled><span class="checkbox disabled"></span></label><span class="chip chip-sm" style="background:var(--pos-soft);color:var(--pos)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></span><div class="row-main"><a class="row-title" href="#">З чорної картки</a><div class="row-sub">Mono White · 00:21</div></div><div class="row-amt"><span class="amount amt-pos">+2 000,00 ₴</span></div><button class="btn btn-ghost btn-sm un-do" type="button">Завершити</button></div></div></div></div><div class="ref-group"><h3>Рядок об'єднаного переказу: рахунки й час, коли й ким об'єднано («автоматично» позначкою), «Роз'єднати»</h3><div class="ref-stack" style="max-width:none"><div class="card list"><div class="row un-row"><span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span><div class="row-main"><a class="row-title" href="#">На білу картку</a><div class="row-sub"><span>Mono Black → Mono White · 14 груд., 14:05</span></div><div class="row-sub"><span>Об'єднано 14 груд., 14:05</span><span class="pill">автоматично</span></div></div><div class="row-amt"><span class="amount amt-muted">500,00 ₴</span></div><button class="btn btn-ghost btn-sm un-do" type="button">Роз'єднати</button></div></div></div></div><div class="ref-group"><h3>Картка «Об'єднано з двох операцій» у бічній колонці сторінки переказу</h3><div class="ref-stack" style="max-width:none"><div class="card un-merge"><p><b>Об'єднано з двох операцій</b>14 грудня 2026, 14:05 · автоматично</p><button class="btn btn-ghost btn-sm" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20v-7M12 13 6 5M12 13l6-8M6 9V5h4M18 9V5h-4"/></svg>Роз'єднати</button></div></div></div><div class="ref-group"><h3>Сповіщення з дією після об'єднання</h3><div class="ref-stack" style="max-width:none"><div class="toast toast-ok"><span class="toast-mark"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></span><div class="toast-body"><b>Об'єднано в переказ</b><span>Mono Black → Mono White, 2 000,00 ₴</span></div><button class="btn btn-ghost btn-sm" type="button">Скасувати</button></div></div></div>"""


def unsorted_parts():
    return UNSORTED_PARTS_BODY


ACCESS_PARTS_BODY = """<div class="ref-group"><h3>Рядок токена: назва, доступ, гаманець, підказка токена, дати, «Відкликати»; протермінований — пігулка neg і приглушена назва</h3><div class="card"><div class="list">
<div class="token-row"><div class="token-main"><div class="token-name"><span>Claude Code</span><span class="pill pill-accent">Читання і зміни</span></div><div class="token-meta">Сімейний гаманець · <span class="mono">wsat_…ipfE</span></div><div class="token-meta">Створено 14.12.2026 · Використано сьогодні о 10:42 · Діє до 14.03.2027</div></div><button class="btn btn-ghost btn-sm">Відкликати</button></div>
<div class="token-row is-expired"><div class="token-main"><div class="token-name"><span>Звіти за місяць</span><span class="pill">Лише читання</span><span class="pill pill-neg">Протермінований</span></div><div class="token-meta">Особисті витрати · <span class="mono">wsat_…Lw9d</span></div><div class="token-meta">Створено 01.09.2026 · Використано 28.11.2026 · Діяв до 30.11.2026</div></div><button class="btn btn-ghost btn-sm">Відкликати</button></div>
</div></div></div>
<div class="ref-group"><h3>Поле з копіюванням: значення лише для читання моноширинним шрифтом і кнопка «Копіювати»</h3><div class="field"><label for="ref-copy">Токен</label><div class="copy-field"><input id="ref-copy" class="input" readonly value="wsat_Example0Token0Value0For0Mockups0Only0abcdef"><button class="btn">Копіювати</button></div></div></div>
<div class="ref-group"><h3>Фрагмент коду: команда переноситься; конфігурація з <code>code-snippet-pre</code> зберігає відступи й прокручується</h3><div class="ref-stack">
<pre class="code-snippet">claude mcp add --transport http walletstate https://walletstate.example.com/api/mcp --header "Authorization: Bearer wsat_…"</pre>
<pre class="code-snippet code-snippet-pre">{
  "mcpServers": {
    "walletstate": { "type": "http", "url": "https://walletstate.example.com/api/mcp" }
  }
}</pre></div></div>
<div class="ref-group"><h3>Сповіщення в діалозі (.callout): застереження й причина, чому дія не йде далі; сегменти на всю ширину поля (.seg-full) з підписом групи (.field-label)</h3><div style="display:flex;flex-direction:column;gap:var(--sp-3);max-width:420px"><div class="callout callout-warn" role="note">Скопіюйте токен зараз: після закриття вікна його не буде видно.</div><div class="callout callout-neg" role="alert">У вас уже 20 токенів — це максимум. Відкличте непотрібний, щоб створити новий.</div><div class="field"><span class="field-label">Термін дії</span><div class="seg-full"><div class="segmented" role="radiogroup" aria-label="Термін дії"><button type="button" role="radio" aria-checked="false">30 днів</button><button type="button" class="on" role="radio" aria-checked="true">90 днів</button><button type="button" role="radio" aria-checked="false">Рік</button><button type="button" role="radio" aria-checked="false">Без терміну</button></div></div></div></div></div>"""


def access_parts():
    return ACCESS_PARTS_BODY


def payment_parts():
    caret = icon("caret", 16)
    head = '<div class="pay-row pay-head"><span class="grid-head">Виплата · рахунок</span><span class="grid-head num">Шт.</span><span class="grid-head num">Нетто</span><span class="grid-head pay-end">Статус</span></div>'
    pay = lambda open_, title, note, units, net, status, muted="": (
        f'<div class="pay-row pay"><button class="pay-disc" type="button" aria-expanded="{"true" if open_ else "false"}">{caret}'
        f'<span class="pay-part-name"><span class="row-title">{title}</span><span class="row-sub">{note}</span></span></button>'
        f'<span class="amount num{muted}">{units}</span><span class="amount amt-pos num">{net}</span><span class="pay-acts">{status}</span></div>')
    part = lambda name, sub, units, net, acts, warn=False, struck=False: (
        f'<div class="pay-row pay-part"><span class="pay-part-name"><span>{name}</span><span class="row-sub{" text-warn" if warn else ""}">{sub}</span></span>'
        f'<span class="amount num">{units}</span><span class="amount num{" amt-muted amt-struck" if struck else ""}">{net}</span><span class="pay-acts">{acts}</span></div>')
    soft = '<button class="btn btn-soft btn-sm" type="button">Записати</button>'
    ghost = '<button class="btn btn-ghost btn-sm" type="button">Прив\'язати</button>'
    quiet = lambda t: f'<button class="btn-quiet" type="button">{t}</button>'
    rows = (head
        + pay(True, "10 чер 2026 · Купон", "82,85 ₴ / шт.", "50", "+4 142,50", '<span class="pill">до запису 2 з 3</span>')
        + part("Mono ОВДП", "→ Mono Black", "20", "+1 657,00", '<a class="pill pill-pos pill-link" href="#">записано ›</a>')
        + part("Inzhur", "→ Inzhur", "20", "+1 657,00", soft + ghost + quiet("Пропустити"))
        + part("ICU Broker", "немає рахунку виплати", "10", "+828,50", '<button class="btn btn-ghost btn-sm" type="button">Налаштувати виплату</button>' + quiet("Пропустити"), warn=True)
        + pay(False, "9 гру 2026 · Купон", "3 рахунки", "50", "+4 142,50", '<span class="sched-status">очікується</span>')
        + pay(True, "9 гру 2025 · Купон", "82,85 ₴ / шт.", "20", "+1 657,00", '<span class="pill pill-pos">закрито</span>')
        + part("Mono ОВДП", "→ Mono Black", "20", "+1 657,00", '<a class="pill pill-accent pill-link" href="#">прив\'язано ›</a>' + quiet("Повернути"))
        + part("ICU Broker", "виплачено поза гаманцем", "10", "+828,50", '<span class="pill">пропущено</span>' + quiet("Повернути"), struck=True))
    phone = ('<div class="card card-pad card-due pay-card"><div class="pay-card-line"><span style="font-weight:600">Купон · 10 чер 2026</span><span class="pill">2 з 3</span></div>'
        '<div class="pay-card-part"><div class="pay-card-line"><span>Inzhur · 20 шт.</span><span class="amount amt-pos" style="font-weight:600">+1 657,00 ₴</span></div><span class="row-sub">на Inzhur</span>'
        f'<div class="pay-acts"><button class="btn btn-primary btn-sm" type="button">Записати</button>{ghost}{quiet("Пропустити")}</div></div>'
        '<div class="pay-card-part"><div class="pay-card-line"><span>ICU Broker · 10 шт.</span><span class="amount amt-pos" style="font-weight:600">+828,50 ₴</span></div><span class="row-sub text-warn">немає рахунку виплати</span>'
        f'<div class="pay-acts"><button class="btn btn-ghost btn-sm" type="button">Налаштувати виплату</button>{quiet("Пропустити")}</div></div></div>')
    cand = lambda on, date, title, sub, amt: (
        f'<label class="cand-row{" on" if on else ""}"><input type="radio" name="cand"{" checked" if on else ""}><span class="cand-date" style="font-size:13px">{date}</span>'
        f'<span class="cand-main"><span>{title}</span><span class="row-sub">{sub}</span></span><span class="amount amt-pos" style="text-align:right">{amt}</span></label>')
    link = ('<div class="link-grid"><div class="link-col"><div class="kv"><span style="color:var(--text-2)">Розраховано</span><span class="amount">110,00 − 15,40 = <b>94,60 ₴</b></span></div>'
        '<div class="field"><label for="ln-q">Надходження на Mono Black</label><input id="ln-q" class="input" type="search" placeholder="Пошук за описом або сумою"></div>'
        '<div class="cand-list" role="radiogroup" aria-label="Кандидати">'
        + cand(True, "21 чер 2026", "Виплата доходу ЗНКІФ Inzhur REIT", "з імпорту · Нерозібрані", "+94,10 ₴")
        + cand(False, "20 чер 2026", "Переказ від Петро К.", "Інші доходи", "+95,00 ₴") + '</div></div>'
        '<div class="card card-pad link-col card-soft"><span class="row-title">Як буде записано</span><div class="kv"><span>Mono Black</span><span class="amount amt-pos">+94,10 ₴</span></div>'
        '<div class="field"><label for="ln-g">Брутто · Дивіденди й виплати фондів</label><input id="ln-g" class="input mono" value="109,50"></div>'
        f'<div class="diff-note">{icon("alert", 18)}<span><b class="text-warn">−0,50 ₴</b> від розрахованого нетто. Податки лишились розраховані, різниця пішла в брутто.</span></div></div></div>')
    sel = lambda opts: '<select class="select">' + ''.join(f'<option>{o}</option>' for o in opts) + '</select>'
    payout = ('<div class="payout-row grid-head"><span class="grid-head">Рахунок з паперами</span><span class="grid-head">Рахунок виплати</span><span></span></div>'
        '<div class="payout-row"><span class="pay-part-name"><span>ICU Broker</span><span class="row-sub">30 шт.</span></span>'
        f'<div class="field">{sel(["Оберіть…", "Mono Black"])}<span class="field-hint text-warn">потрібен рахунок виплати</span></div><span></span></div>'
        '<div class="payout-row"><span class="pay-part-name"><span>Inzhur</span><span class="row-sub">20 шт.</span></span>'
        f'<div class="field">{sel(["той самий рахунок", "Mono Black"])}</div><span></span></div>')
    return (group("Виплата з частинами по рахунках: до запису, записано, без рахунку виплати, очікується, прив'язано, пропущено",
                  f'<div class="card"><div class="pay-grid">{rows}</div></div>', "ref-scroll")
            + group("Та сама виплата у вузькій картці: стан під сумою, кнопки під рядком",
                    f'<div class="card" style="max-width:466px"><div class="pay-grid">{rows}</div></div>', "ref-scroll")
            + group("Виплата на телефоні: картка з частинами", f'<div style="max-width:380px">{phone}</div>', "ref-stack")
            + group("Діалог «Прив'язати операцію»: кандидати й попередній перегляд", f'<div style="max-width:760px">{link}</div>', "ref-stack")
            + group("Діалог налаштувань виплат: куди надходять виплати рахунків", f'<div style="max-width:620px">{payout}</div>', "ref-stack"))


def price_job_parts():
    play = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'
    play18 = play.replace('width="14" height="14"', 'width="18" height="18"')
    down = icon("caret", 14)
    right = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
    run = lambda caret, who, dates, started, took, status, prices, cls="": (
        f'<tr{cls}><td><button type="button" class="run-who" aria-expanded="{"true" if caret is down else "false"}">{caret}{who}</button></td>'
        f'<td>{dates}</td><td>{started}</td><td>{took}</td><td>{status}</td><td class="num">{prices}</td></tr>')
    jobs = (
        '<div class="card"><div class="report-table-wrap"><table class="report-table report-table-records"><thead><tr>'
        '<th scope="col">Завдання</th><th scope="col">Останній запуск</th><th scope="col">Наступний</th><th scope="col"><span class="visually-hidden">Дії</span></th></tr></thead><tbody>'
        '<tr><td><a class="job-name" href="#">Курси НБУ</a><span class="cell-sub">Усі валюти каталогу з кодом ISO 4217 → UAH</span></td>'
        '<td><span class="pill pill-pos">Успішно</span><span class="cell-sub">Сьогодні, 03:00 · 41 ціна</span></td><td>Завтра о 03:00</td>'
        f'<td class="num"><button class="btn btn-soft btn-sm" type="button">{play}Запустити</button></td></tr>'
        '<tr><td><a class="job-name" href="#">Криптовалюти (CoinGecko)</a><span class="cell-sub">Обрані монети → USD</span></td>'
        '<td><span class="pill pill-warn">З проблемами</span><span class="cell-sub">Сьогодні, 03:02 · 99 цін · 1 проблема</span></td><td>Завтра о 03:00</td>'
        f'<td class="num"><button class="btn btn-soft btn-sm" type="button">{play}Запустити</button></td></tr>'
        '</tbody></table></div></div>')
    rows = (
        '<div class="card"><div class="report-table-wrap"><table class="report-table report-table-records"><thead><tr>'
        '<th scope="col">Запуск</th><th scope="col">Дати</th><th scope="col">Почато</th><th scope="col">Тривалість</th><th scope="col">Статус</th><th scope="col" class="num">Цін</th></tr></thead><tbody>'
        + run(right, "Вручну · Олена К.", "01.11–30.11.2026", "Сьогодні, 10:42", "—", '<span class="pill pill-accent pill-dot">Триває</span>', "—")
        + run(down, "За розкладом", "15.12.2026", "Сьогодні, 03:00", "2 хв 31 с", '<span class="pill pill-warn">З проблемами</span>', "99", ' class="is-open"')
        + '<tr class="problems"><td colspan="6"><ul class="problem-list"><li><span class="mono">XYZ</span><span class="problem-date">15.12.2026</span><span>CoinGecko не має ціни для «no-such-coin»</span></li></ul></td></tr>'
        + run(right, "За розкладом", "14.12.2026", "Вчора, 03:00", "1 с", '<span class="pill pill-neg">Не вдалося</span>', "0")
        + '</tbody></table></div></div>')
    chip = lambda t: f'<span class="chip chip-sm" style="background:var(--surface-hi);color:var(--text-2)">{t}</span>'
    assets = (
        '<div class="card"><div class="report-table-wrap"><table class="report-table report-table-records"><thead><tr>'
        '<th scope="col">Актив</th><th scope="col">Ключ у джерелі</th><th scope="col"><span class="visually-hidden">Дії</span></th></tr></thead><tbody>'
        f'<tr><td><div class="asset-cell">{chip("BTC")}<div><div>Bitcoin</div><span class="cell-sub mono">BTC</span></div></div></td><td class="mono">bitcoin</td>'
        f'<td class="num"><button class="icon-btn" type="button" aria-label="Дії з BTC">{icon("more", 16)}</button></td></tr>'
        '</tbody></table></div></div>')
    phone = (
        '<div class="card list job-rows">'
        f'<div class="row"><div class="row-main"><div class="row-title">Курси НБУ</div><div class="row-sub"><span class="pill pill-pos">Успішно</span><span>Сьогодні, 03:00 · 41 ціна</span></div></div><button class="icon-btn" type="button" aria-label="Запустити «Курси НБУ»">{play18}</button></div>'
        f'<div class="row"><div class="row-main"><div class="row-title">Фонди Inzhur</div><div class="row-sub"><span class="pill pill-neg">Не вдалося</span><span>Сьогодні, 03:00 · 1 проблема</span></div></div><button class="icon-btn" type="button" aria-label="Запустити «Фонди Inzhur»">{play18}</button></div>'
        '</div>')
    return (group("Завдання: назва з поясненням, статус останнього запуску, наступний запуск, «Запустити»", jobs, "ref-scroll")
            + group("Запуски: перший стовпець відкриває запуск; відкритий показує проблеми під рядком (актив, дата, повідомлення); «Триває» — акцентна пігулка з крапкою", rows, "ref-scroll")
            + group("Активи завдання: чип, назва, ключ у джерелі моноширинним шрифтом, меню дій", assets, "ref-scroll")
            + group("Завдання на телефоні (до 640 px): рядки зі статусом і кнопкою запуску", f'<div style="max-width:380px">{phone}</div>', "ref-stack"))


def zone_picker():
    srch = icon("search", 16)
    def opt(name, off, sel=False, hover=False):
        cls = "zone-opt" + (" is-hover" if hover else "")
        return f'<button type="button" class="{cls}" role="option" aria-selected="{"true" if sel else "false"}">{name}<span class="zone-off">{off}</span></button>'
    pop = ('<div class="menu zone-pop {extra}" role="listbox" aria-label="Часовий пояс">'
           f'<div class="search-box">{srch}<input class="input" aria-label="Пошук поясу" value="euro"></div><div class="zone-list">'
           + opt("Europe/Kirov", "UTC+03:00") + opt("Europe/Kyiv", "UTC+02:00", sel=True) + opt("Europe/Lisbon", "UTC+00:00", hover=True)
           + opt("Europe/Ljubljana", "UTC+01:00") + opt("Europe/London", "UTC+00:00") + '</div></div>')
    closed = ('<div class="field" style="width:100%"><label id="ref-z1">Часовий пояс</label>'
              '<button type="button" class="select zone-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="ref-z1"><span>Europe/Kyiv</span><span class="zone-off">UTC+02:00</span></button>'
              '<span class="field-hint">У цьому поясі показуються дати й час.</span></div>')
    focus = closed.replace('class="select zone-btn"', 'class="select zone-btn is-focus"').replace("ref-z1", "ref-z2")
    opened = ('<div class="field" style="width:100%"><label id="ref-z3">Часовий пояс</label>'
              '<button type="button" class="select zone-btn is-focus" aria-haspopup="listbox" aria-expanded="true" aria-labelledby="ref-z3"><span>Europe/Kyiv</span><span class="zone-off">UTC+02:00</span></button>'
              + pop.replace("{extra}", "zone-pop-overlay") + '</div>')
    return (group("Кнопка · закрита і з фокусом", closed + focus, "ref-stack")
            + group("Відкрита · пошук «euro», обраний пояс виділено, зсув UTC справа", opened, "ref-stack"))


def dashboard_parts():
    amt = lambda v, cls="": f'<span class="amount{cls}">{v}</span>'
    head = lambda title, edit=False: (
        '<div class="dash-card-head">' + (f'<span class="dash-grip" aria-hidden="true">{icon("grip", 16)}</span>' if edit else "") + f'<h3>{title}</h3>'
        + (f'<button class="icon-btn dash-menu-btn" type="button" aria-label="Дії з карткою «{title}»">{icon("more")}</button>' if edit else "") + '</div>')
    worth = f'<div class="dash-figure">{amt("476 580,00 ₴")}</div><div class="dash-figures">{amt("11 483,86 $")}{amt("9 899,88 €")}</div><p class="dash-note">Не враховано: 1 Гараж · <a href="#">вказати ціну</a></p>'
    line = lambda ic, name, sums, value, link=False, pill="": (
        f'<li class="dash-line"><span class="dash-line-icon">{icon(ic, 18)}</span>'
        + (f'<a class="dash-line-name" href="#">{name}{pill}</a>' if link else f'<span class="dash-line-name">{name}{pill}</span>')
        + f'<span class="dash-line-sums">{"".join(amt(s) for s in sums)}' + (f'<span class="dash-line-value">{amt("≈ " + value)}</span>' if value else "") + '</span></li>')
    lines = ('<ul class="dash-lines">' + line("folder", "Банки", ["84 300,00 ₴", "1 200,00 $"], "134 100,00 ₴")
             + line("cash", "Готівка вдома", ["6 500,00 ₴"], None, True) + line("card", "Стара картка", ["0,00 ₴"], None, True, '<span class="pill">архів</span>') + '</ul>')
    card = lambda title, body, w, h, edit=False, cls="": (
        f'<section class="card dash-card dash-w-{w}{cls}" style="--dash-h:{h}" aria-label="{title}">{head(title, edit)}<div class="dash-card-body">{body}</div>'
        + ('<span class="dash-resize" aria-hidden="true"></span>' if edit else "") + '</section>')
    frame = lambda body, cls="": f'<div style="container: page / inline-size; width: 100%"><div class="dash-grid{cls}">{body}</div></div>'
    tabs_ = (f'<div class="dash-bar" style="margin:0"><nav class="tabs tabs-scroll" aria-label="Дашборди"><a class="tab active" href="#" aria-current="page">Огляд</a><a class="tab" href="#">Інвестиції</a>'
             f'<a class="tab" href="#">Щоденні гроші</a></nav><button class="icon-btn" type="button" aria-label="Дії з дашбордом «Огляд»">{icon("more")}</button></div>')
    fail = '<div class="dash-message" role="alert"><p>Не вдалося завантажити.</p><button class="btn btn-ghost btn-sm" type="button">Спробувати ще раз</button></div>'
    gone = '<div class="dash-message"><p>Вибраних рахунків і папок більше немає.</p><button class="btn btn-ghost btn-sm" type="button">Налаштувати</button></div>'
    load = '<div class="skeleton" style="height:28px;width:60%"></div><div class="skeleton skeleton-sub"></div>'
    chosen = lambda items, on, label: (f'<div class="period-choice" role="group" aria-label="{label}">' + "".join(
        f'<button class="period-opt" type="button" aria-pressed="{"true" if o == on else "false"}">{o}</button>' for o in items) + '</div>')
    view_btn = lambda text, on=False: (
        f'<button class="btn btn-ghost dash-view-btn{" is-chosen" if on else ""}" type="button" aria-haspopup="dialog" aria-expanded="false" aria-label="Період, крок і валюта: {text}">'
        f'{icon("calendar", 16)}<span>{text}</span>{icon("caret", 14)}</button>')
    view = (view_btn("Як у картках") + view_btn("Минулий місяць · Тижні · USD", True)
            + '<div class="menu dash-view-pop"><div class="dash-view-choice"><section><h3>Період<small>4 з 7 карток</small></h3>'
            + chosen(["Як у картках", "Цей місяць", "Минулий місяць", "Свій період"], "Минулий місяць", "Період") + '</section><section><h3>Крок графіків<small>1 з 7 карток</small></h3>'
            + chosen(["Автоматично", "Дні", "Тижні"], "Тижні", "Крок графіків") + '</section>'
            + '<section><h3>Валюта<small>5 з 7 карток</small></h3>' + chosen(["Як у картках", "UAH, ₴", "USD, $"], "USD, $", "Валюта") + '</section>'
            + '<p class="dash-view-foot"><button class="btn btn-ghost btn-sm" type="button">Скинути</button></p></div></div>')
    types = (f'<div class="dash-types" role="radiogroup" aria-label="Тип картки"><button class="dash-type" type="button" role="radio" aria-checked="true"><b>{icon("coin", 16)}Чиста вартість</b><span>Сума рахунків в одній чи кількох валютах</span></button>'
             f'<button class="dash-type" type="button" role="radio" aria-checked="false"><b>{icon("wallet", 16)}Баланси</b><span>Рядок на кожну папку чи рахунок</span></button></div>')
    period = ('<div class="dash-sub"><p class="dash-period"><b>Цей місяць</b> · 1–19 грудня 2026</p>'
              '<p class="dash-links"><a href="#">Аналітика</a><a href="#">Операції</a></p></div>')
    narrowed = f'<p class="dash-filter">{icon("filters", 14)}<span>Рахунок: Mono Black · Категорія: Кафе · ще 1</span></p>'
    sum_ = lambda label, v, was, pct="", cls="": f'<div><dt>{label}</dt><dd>{amt(v, cls)}<span class="dash-was">було {amt(was)}{" · " + pct if pct else ""}</span></dd></div>'
    flow = ('<dl class="dash-flow">' + sum_("Доходи", "52 000,00 ₴", "50 000,00 ₴", "+4 %") + sum_("Витрати", "26 900,00 ₴", "23 600,00 ₴", "+14 %")
            + sum_("Результат", "+25 100,00 ₴", "+26 400,00 ₴", cls=" amt-pos") + '</dl>')
    top = lambda name, v, share, rest=False: (
        '<li>' + (f'<span class="dash-top-name is-rest">{name}</span>' if rest else f'<a class="dash-top-name" href="#">{name}</a>')
        + f'{amt(v)}<span class="dash-share">{share} %</span><span class="dash-bar-track{" is-rest" if rest else ""}" aria-hidden="true"><span style="--share:{share}"></span></span></li>')
    ranked = ('<p class="dash-asset"><span>Витрати</span>' + amt("26 900,00 ₴") + '</p><ol class="dash-top">' + top("Продукти", "9 800,00 ₴", 36) + top("Житло", "8 200,00 ₴", 30)
              + top("Транспорт", "3 100,00 ₴", 12) + top("Решта: 5 категорій", "5 800,00 ₴", 22, True) + '</ol>')
    span = lambda text, to: f'<div class="dash-sub"><p class="dash-period"><b>{text}</b></p><p class="dash-links"><a href="#">{to}</a></p></div>'
    row = lambda name, sub, sums, ic="", value="": (
        '<li class="dash-line">' + (f'<span class="dash-line-icon">{icon(ic, 18)}</span>' if ic else "")
        + f'<span class="dash-line-text"><a class="dash-line-name" href="#">{name}</a><span class="dash-line-sub">{sub}</span></span>'
        + f'<span class="dash-line-sums">{sums}' + (f'<span class="dash-line-value">{value}</span>' if value else "") + '</span></li>')
    entries = (span("За весь час", "Операції") + '<ul class="dash-lines">'
               + row("Сільпо", "Mono Black → Продукти · 19 грудня", amt("−842,50 ₴"), "cart")
               + row("Переказ на спільну картку", "Mono Black → Privat Універсальна · 18 грудня", amt("3 000,00 ₴", " amt-muted"), "forward")
               + row("Зарплата", "Зарплата → Mono Black · 17 грудня", amt("+26 000,00 ₴", " amt-pos"), "incoming")
               + row("Купівля євро", "Mono Black → Mono EUR · 16 грудня", amt("−9 740,00 ₴") + amt("+200,00 €", " amt-pos"), "exchange")
               + row("Кав’ярня на розі", "Готівка → Кафе · 15 грудня", amt("−165,00 ₴"), "cart")
               + '</ul><p class="dash-more">Є ще операції · <a href="#">показати всі</a></p>')
    payments = (span("Найближчі 90 днів", "Інструменти") + '<p class="dash-group">До запису<span class="pill pill-accent">1</span></p><ul class="dash-lines">'
                + row("Депозит Mono", "нарахування · 6 грудня, 13 днів тому", amt("109,87 ₴")) + '</ul><p class="dash-group">Попереду</p><ul class="dash-lines">'
                + row("ОВДП 238968", "купон · 10 січня 2027", amt("2 485,50 ₴")) + row("Inzhur REIT", "виплата · 20 січня 2027", amt("946,00 ₴"), value="прогноз")
                + row("Депозит Privat", "завершення строку, пролонгується · 2 лютого 2027", "") + row("ОВДП 231010", "погашення · 10 лютого 2027", amt("15 000,00 ₴")) + '</ul>')
    unsorted = f'<div class="dash-figure">7 операцій</div><div class="dash-figures">{amt("+1 200,00 ₴")}{amt("−50,00 $")}</div><p class="dash-more"><a href="#">Розібрати</a></p>'
    return (group("Вкладки дашбордів з меню", tabs_, "ref-stack")
            + group("Спільні період, крок і валюта: кнопка поруч із вкладками та її вікно", view, "ref-stack")
            + group("Картки «Чиста вартість» і «Баланси»", frame(card("Чиста вартість", worth, 12, 2) + card("Усі рахунки", lines, 12, 3)), "ref-stack")
            + group("Картки з фільтром: період, звуження, суми з порівнянням, топ із частками", frame(card("Витрати й доходи", period + narrowed + flow, 12, 3) + card("Топ категорій", period + ranked, 12, 4)), "ref-stack")
            + group("Рядки операцій і виплат, черга «Нерозібране»", frame(card("Операції", entries, 12, 5) + card("Найближчі виплати", payments, 12, 5) + card("Нерозібране", unsorted, 12, 2)), "ref-stack")
            + group("Стани картки: завантаження, помилка, вибраного більше немає", frame(card("Чиста вартість", load, 12, 2) + card("Чиста вартість", fail, 12, 2) + card("Старі картки", gone, 12, 2)), "ref-stack")
            + group("Режим редагування: картка, місце для перетягнутої, додавання", frame(card("Чиста вартість", worth, 12, 2, True) + '<div class="dash-slot" style="grid-column: 1 / -1"></div>'
                    + f'<button class="dash-add" type="button" style="grid-column: 1 / -1">{icon("plus", 16)}Додати картку</button>', " is-editing"), "ref-stack")
            + group("Вибір типу в редакторі картки", types, "ref-stack"))


def chart_parts():
    amt = lambda v, cls="": f'<span class="amount{cls}">{v}</span>'
    key = lambda kind, text, v="": f'<span><i class="chart-key {kind}"></i>{text}{" " + amt(v) if v else ""}</span>'
    partial = '<span class="pill">неповний</span>'
    months = ["лип", "сер", "вер", "жов", "лис", "гру"]
    flows = [(61290, 83410), (61180, 66205), (66870, 45390), (61420, 48115), (61102, 54260), (66744.6, 49335.5)]
    rent = [(18000, 4200), (18000, 5100), (18000, 27400), (18500, 4900), (18500, 6300), (18500, 3800)]
    card = lambda title, body: (
        f'<section class="card chart-card"><div class="chart-head"><h2>{title}</h2><label>Крок<select class="select"><option>Автоматично</option></select></label></div>{body}</section>')
    legend = f'<p class="chart-readout is-legend">{key("is-income", "Доходи")}{key("is-expenses", "Витрати")}{key("is-partial", "Неповний період")}</p>'
    readout = (f'<p class="chart-readout" aria-live="polite"><span><span class="chart-when">1–13 грудня 2026</span>{partial}</span>'
               f'{key("is-income", "Доходи", "66 744,60 ₴")}{key("is-expenses", "Витрати", "49 335,50 ₴")}<span>Результат {amt("+17 409,10 ₴", " amt-pos")}</span></p>')
    worth = '<p class="chart-readout is-legend"><span><span class="chart-when">30 вересня 2026</span></span><span>' + amt("452 480,00 ₴") + '</span></p>'
    left = '<p class="chart-left">Не враховано на 30.09.2026: 1 Гараж · <a href="#">вказати ціну</a></p>'
    table = ('<table class="chart-table"><thead><tr><th scope="col">Місяць</th><th scope="col">Доходи</th><th scope="col">Витрати</th></tr></thead><tbody>'
             f'<tr><th scope="row">Листопад 2026</th><td>{amt("61 102,00 ₴")}</td><td>{amt("54 260,00 ₴")}</td></tr>'
             f'<tr><th scope="row">Грудень 2026 {partial}</th><td>{amt("66 744,60 ₴")}</td><td>{amt("49 335,50 ₴")}</td></tr></tbody></table>')
    message = ('<section class="card chart-card"><div class="chart-message"><h3>Для графіка потрібна одна валюта</h3><p>Виберіть валюту, і суми всіх активів складуться разом.</p>'
               '<button class="btn btn-soft" type="button">Показати в UAH</button></div></section>')
    wide = lambda title, body: group(title, f'<div style="max-width: 480px">{body}</div>', "")
    toggle = f'<button class="icon-btn" type="button" aria-label="Показати таблицею">{icon("table", 18)}</button>'
    in_card = lambda title, value, keys, plot: (
        f'<section class="card dash-card dash-w-12" style="--dash-h:4; height:384px" aria-label="{title}"><div class="dash-card-head"><h3>{title}</h3></div><div class="dash-card-body">'
        f'<div class="dash-chart">{value}<div class="dash-chart-bar">{keys}{toggle}</div>{plot}</div></div></section>')
    in_cards = ('<div style="display:grid;gap:var(--sp-4)">'
                + in_card("Чиста вартість у часі", f'<div class="dash-chart-value"><div class="dash-figure">{amt("476 580,00 ₴")}</div><p>{amt("+13 680,00 ₴")} · +3 % з 30.06.2026</p></div>',
                          worth, charts.line(438, 225, months, 462900, [447300, 441850, 452480, 461200, 470050, 476580], {5}, 2))
                + in_card("Витрати на кафе", "", f'<p class="chart-readout is-legend">{key("is-expenses", "Витрати")}{key("is-partial", "Неповний період")}</p>',
                          charts.bars(438, 270, months, flows, {5}, sides=("expenses",)))
                + in_card("Результат оренди", "", f'<p class="chart-readout is-legend">{key("is-result", "Результат")}{key("is-partial", "Неповний період")}</p>',
                          charts.bars(438, 270, months, rent, {5}, name="Результат по місяцях", sides=("result",))) + "</div>")
    parts = [("Продукти", "9 800,00 ₴", "36 %", 36.4), ("Житло", "8 200,00 ₴", "30 %", 30.5), ("Транспорт", "3 100,00 ₴", "12 %", 11.5),
             ("Кафе", "2 400,00 ₴", "9 %", 8.9), ("Здоров’я", "1 500,00 ₴", "6 %", 5.6), ("Решта: 3 категорії", "1 900,00 ₴", "7 %", 7.1)]
    eight = [(f"Категорія {i}", f"{(9 - i) * 500 + 1000:,} ₴".replace(",", " "), f"{((9 - i) * 5 + 10) / 2.6:.0f} %", (9 - i) * 5 + 10) for i in range(1, 9)]
    ring_card = lambda title, body: (f'<section class="card dash-card dash-w-12" aria-label="{title}"><div class="dash-card-head"><h3>{title}</h3></div>'
                                     f'<div class="dash-card-body">{body}</div></section>')
    rings = ('<div style="display:grid;gap:var(--sp-4)">' + ring_card("Топ категорій", charts.ring_view(parts, "26 900,00 ₴"))
             + ring_card("Позначений сектор", charts.ring_view(parts, "26 900,00 ₴", marked=1))
             + ring_card("Усі вісім кольорів", charts.ring_view(eight, "26 000,00 ₴")) + "</div>")
    split = [("Фіатна валюта", "50 000,00 ₴", "50 %", False, [("UAH", "30 000,00 ₴", "30 %", 30), ("USD", "15 000,00 ₴", "15 %", 15), ("EUR", "5 000,00 ₴", "5 %", 5)]),
             ("Фонд", "30 000,00 ₴", "30 %", False, [("Фонд «Обрій»", "30 000,00 ₴", "30 %", 30)]),
             ("Криптовалюта", "20 000,00 ₴", "20 %", False, [("BTC", "16 000,00 ₴", "16 %", 16), ("Решта: 3 активи", "4 000,00 ₴", "4 %", 4)])]
    shades = [(f"Група {n}", "10 500,00 ₴", "13 %", True, [(f"Актив {k}", "1 750,00 ₴", "2 %", 2) for k in range(1, 7)]) for n in range(1, 9)]
    double = ('<div style="display:grid;gap:var(--sp-4)">' + ring_card("Розподіл балансу", charts.rings_view(split, "100 тис. ₴"))
              + ring_card("Позначена група", charts.rings_view(split, "100 тис. ₴", marked=(0, None)))
              + ring_card("Позначений актив", charts.rings_view(split, "100 тис. ₴", marked=(0, 1)))
              + ring_card("Усі відтінки", charts.rings_view(shades, "84 тис. ₴")) + "</div>")
    came = [("income", "Робота", 40000), ("income", "Оренда", 10000)]
    went = [("expenses", "Дім", 18000), ("expenses", "Їжа", 12000), ("expenses", "Таксі", 5000), ("invested", "Облігації", 6000), ("invested", "Fund A", 3000),
            ("deposits", "Скарбничка", 4000), ("rest", "Залишилось", 2000)]
    flow_card = lambda title, marked=None: ring_card(title, charts.flow_sums(50000, 35000, 9000, 4000) + charts.flow_view(came, went, 280, marked=marked))
    flows_wide = f'<div style="display:grid;gap:var(--sp-4)">{flow_card("Рух коштів")}{flow_card("Позначений рядок", (1, 3))}</div>'
    of = (("Витрати", "41 000,00 ₴"), ("Доходи", "50 000,00 ₴"))
    meters = ('<div style="display:grid;gap:var(--sp-4);grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">'
              + ring_card("Без цілі", charts.meter_view(*of, 82)) + ring_card("У межах цілі", charts.meter_view(*of, 82, 90, "AtMost"))
              + ring_card("Ціль ще не досягнуто", charts.meter_view(*of, 82, 100, "AtLeast")) + ring_card("Понад 100 %", charts.meter_view(("Витрати", "67 000,00 ₴"), of[1], 134))
              + ring_card("Без відсотка", charts.meter_view(of[0], ("Доходи", "0,00 ₴"), None)) + "</div>").replace("dash-w-12", "")
    return (wide("Пари стовпців; нічого не позначено", card("Доходи й витрати", legend + charts.bars(430, 220, months, flows, {5})))
            + wide("Позначена точка: дати й точні суми над графіком", card("Доходи й витрати", readout + charts.bars(430, 220, months, flows, {5}, 5)))
            + wide("Лінія з площею; позначена точка, остання неповна", card("Чиста вартість", worth
                   + charts.line(430, 220, months, 462900, [447300, 441850, 452480, 461200, 470050, 476580], {5}, 2) + left))
            + wide("Ціна: пунктир на рівні останньої відомої, поки нової немає; власні ціни мають свої позначки", card("Ціна фонду",
                   '<p class="chart-readout is-legend"><span><i class="chart-key is-exchange"></i>з обміну</span><span><i class="chart-key is-manual"></i>ручна</span>'
                   '<span><i class="chart-key is-gap"></i>нової ціни немає</span></p>'
                   + charts.price_line(430, 220, {1: "2.12", 7: "8.12", 13: "14.12", 19: "20.12"}, 100.0,
                                       {3: (100.4, "market"), 4: (100.6, "market"), 5: (101.5, "exchange"), 6: (100.9, "market"), 7: (101.0, "market"),
                                        11: (101.4, "market"), 15: (102.2, "manual"), 16: (102.0, "market"), 17: (102.3, "market")}, 20)))
            + wide("Ті самі числа таблицею", card("Доходи й витрати", table))
            + wide("Графіка немає: причина й дія", message)
            + wide("Завантаження", card("Доходи й витрати", '<div class="chart-plot" aria-busy="true" aria-label="Завантаження"><div class="skeleton"></div></div>'))
            + wide("У картці дашборда: без власної рамки, на всю висоту, що лишилась", in_cards)
            + wide("Кільце часток: рядки — його легенда; «Решта» нейтральна", rings)
            + wide("Два кільця: групи всередині, їхні частини назовні; відтінки кольору групи", double)
            + group("Рух коштів: висота вузла — його сума, колір — вид, а не рядок; назви поруч із вузлами", flows_wide, "")
            + wide("Рух коштів у вузькій картці: рядки під малюнком", flow_card("Рух коштів"))
            + group("Шкала: одна сума у відсотках від іншої; ціль названо словами, не лише кольором", meters, ""))


PAGES = [
    ("button", "Кнопка", "Основна дія в'ю, діалогу чи рядка — primary; поруч другорядні ghost або soft. Не більше ~3 слів, дієслово.", btns),
    ("icon-button", "Кнопка-іконка", "Дія без підпису в панелях і рядках; завжди з aria-label.", icon_btns),
    ("input", "Поле вводу", "Підпис над полем, підказка під ним; помилка замінює підказку й фарбує рамку. Суми — моноширинним шрифтом.", inputs),
    ("select", "Список вибору", "Вибір з короткого списку (до ~10 варіантів); довші — поле з пошуком.", selects),
    ("checkbox-switch", "Чекбокс і перемикач", "Чекбокс — вибір у формі до збереження; перемикач — миттєва зміна стану.", checks),
    ("chip-pill", "Чип і пігулка", "Чип — іконка або ініціали сутності; пігулка — короткий статус чи зміна; фільтр-пігулка — перемикач фільтра в списку.", chips),
    ("tag", "Тег", "Мітка ключ=значення на рахунках, операціях і рухах.", tags),
    ("card", "Картка", "Контейнер секції: заголовок, дії праворуч, вміст.", cards),
    ("list-row", "Рядок списку", "Іконка, назва, деталі, сума праворуч; весь рядок клікабельний і веде до деталей.", rows),
    ("tree", "Дерево", "Папки й рахунки; вибраний рядок підсвічено, папки згортаються, елементи перетягуються в іншу папку.", tree),
    ("tabs", "Вкладки і сегменти", "Вкладки перемикають розділи сторінки; сегменти — режим відображення.", tabs),
    ("dialog", "Діалог", "Коротка форма або підтвердження поверх сторінки; одна основна дія праворуч, Esc закриває.", dialog),
    ("menu", "Меню", "Дії над об'єктом; небезпечні — останніми й червоним.", menu),
    ("zone-picker", "Вибір часового поясу", "Пояс із довгого списку: кнопка в формі, поповер з пошуком і зсувом UTC; стрілки рухаються списком, Enter обирає, Esc закриває.", zone_picker),
    ("toast", "Сповіщення", "Підтвердження завершеної дії чи фонового процесу; не для помилок валідації.", toast),
    ("states", "Порожньо, завантаження, помилка", "Кожен список має три стани: порожній пояснює і пропонує першу дію, завантаження — скелетон, помилка — повтор і ідентифікатор запиту.", states),
    ("amount", "Сума", "Єдиний спосіб показувати гроші й кількості.", amounts),
    ("tag-input", "Поле тегів", "Додавання тегів ключ=значення з автодоповненням існуючих ключів і значень.", tag_input),
    ("tag-filter", 'Фільтр за тегом', 'Кнопка «Тег» над списком, акцентний чип активного фільтра і поповер з полем ключа та значеннями. Фільтр у адресі: <code>?tag=ключ=значення</code>.', tag_filter),
    ("filter-panel", "Панель фільтрів", "Колонка фільтрів у списку від 1176 px (не вища за вікно, з власною прокруткою) і та сама панель у шторці: пошук, період, тип, дерева з прапорцями, теги, сума; «Фільтри» з лічильником.", filter_panel),
    ("auth-card", "Картка входу", "Вхід, реєстрація й перший гаманець поза каркасом: бренд над карткою, одна основна дія на всю ширину, посилання під карткою. Помилка форми — над кнопкою.", auth_card),
    ("share-parts", "Спільний доступ", "Картка запрошення в налаштуваннях, діалог із кодом групами по чотири, поле коду для приєднання й поле лише для читання.", share_parts),
    ("icon-picker", "Вибір іконки", "Іконка рахунку, категорії, активу чи об'єкта з бібліотеки гаманця: пошук за ключовими словами, групи «Для …» та «Інші», завантаження своєї.", icon_picker),
    ("catalogue-parts", "Каталог: панель, деталі, форма", "Частини екранів каталогу: панель пошуку й фільтрів, список з архівними рядками, поля деталей, сітка форми та рядки «ключ — значення».", catalogue_parts),
    ('entry-parts', 'Частини операцій', 'Сума з активом, рядок руху, перелік похідних рухів, залишки й реєстр: діалог операції, сторінки операції й рахунку.', entry_parts),
    ('report-parts', "Звіт по об'єкту", "Підсумок за активом, таблиця періодів за категоріями, посилання на об'єкт у рядку руху й колонка «Об'єкт» у розширеній формі.", report_parts),
    ("totals-parts", "Суми за категоріями", "Порівняння періодів, підсумок за активами й таблиця папок і категорій: суми категорій ведуть до операцій, різниця нейтрального кольору, на телефоні порівняння стоїть під сумою.", totals_parts),
    ("payment-parts", "Виплати по рахунках", "Виплата, розбита на частини по рахунках з паперами: рядок виплати й частини з діями та статусами, картка частин на телефоні, кандидати й перегляд діалогу «Прив'язати операцію».", payment_parts),
    ("deposit-parts", 'Депозити', 'Вкладка з кількістю, підсумок умов, рядки ставок і податків у діалозі, графік нарахувань, рядок «До запису» й підсумок суми в діалозі запису.', deposit_parts),
    ("unsorted-parts", "Нерозібране", "Частини сторінки «Нерозібране»: сальдо, запропонована пара, панель вибору двох операцій, рядки черги й об'єднаних переказів, картка об'єднання на сторінці операції та сповіщення з дією.", unsorted_parts),
    ("access-parts", "Доступ для AI", "Рядок токена доступу, поле з копіюванням і фрагмент коду для підключення MCP-клієнта.", access_parts),
    ("price-job-parts", "Ціни з джерел", "Таблиця завдань, запуски з відкритими проблемами, активи завдання й завдання рядками на телефоні.", price_job_parts),
    ("chart-parts", "Графіки", "Пари стовпців, лінія з площею і кільце часток. Кольори рядів не означають добре чи погано; неповний період — контуром; точні суми — у рядку над графіком і в таблиці.", chart_parts),
    ("dashboard-parts", "Дашборд", "Вкладки дашбордів, картки сітки та їхні стани, режим редагування й вибір типу в редакторі картки. Ширина картки — 3, 4, 6, 8 або 12 колонок з 12, висота — 1–6 рядів; на планшеті картки стають половинами або цілим рядом, на телефоні — однією колонкою.", dashboard_parts),
]

HEAD = """<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} — WalletState design system</title>
<link rel="stylesheet" href="../styles.css">
<link rel="stylesheet" href="_ref.css">
</head>
<body class="ref">
"""

SCRIPT = '<script type="module">import { renderAmounts } from "./amount.js"; renderAmounts();</script>\n'

for slug, title, note, fn in PAGES:
    body = fn()
    html = HEAD.format(title=title) + (
        f'<header class="ref-head"><a href="index.html">← Компоненти</a><h1>{title}</h1><p>{note}</p></header>\n'
        f'<main class="ref-themes">\n'
        f'<section class="ref-panel" data-theme="light"><h2>Світла тема</h2>{body}</section>\n'
        f'<section class="ref-panel" data-theme="dark"><h2>Темна тема</h2>{body}</section>\n'
        f'</main>\n' + SCRIPT + '</body>\n</html>\n'
    )
    with open(os.path.join(OUT, f"{slug}.html"), "w") as f:
        f.write(html)

links = "".join(f'<a href="{s}.html">{t}<span>{n}</span></a>' for s, t, n, _ in PAGES)
index = HEAD.format(title="Компоненти") + (
    '<header class="ref-head"><a href="../README.md">← Дизайн-система</a><h1>Компоненти</h1>'
    '<p>Базовий набір, з якого будуються всі екрани. Кожна сторінка показує варіанти й стани у світлій і темній темі.</p></header>\n'
    f'<nav class="ref-index">{links}</nav>\n</body>\n</html>\n'
)
with open(os.path.join(OUT, "index.html"), "w") as f:
    f.write(index)
print(len(PAGES), "component pages + index")
