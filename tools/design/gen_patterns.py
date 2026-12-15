import os
import sys

REPO = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "design", "patterns")
UAH = '{"type":"fiat","ticker":"UAH","symbol":"₴"}'


def group(title, body, cls="ref-stack"):
    return f'<div class="ref-group"><h3>{title}</h3><div class="{cls}" style="max-width:none">{body}</div></div>'


def list_detail():
    lst = ('<div class="card list">'
           '<div class="row clickable"><div class="row-main"><div class="row-title">[A] Mono Black</div><div class="row-sub">Банки · картка</div></div>'
           f'<div class="row-amt"><span data-amount="26206.74" data-asset=\'{UAH}\'></span></div><span aria-hidden="true">›</span></div>'
           '<div class="row clickable is-hover"><div class="row-main"><div class="row-title">Депозит березень</div><div class="row-sub">Фінансова подушка · депозит</div></div>'
           f'<div class="row-amt"><span data-amount="30000" data-asset=\'{UAH}\'></span></div><span aria-hidden="true">›</span></div></div>')
    detail = ('<div class="card"><div class="card-head"><a href="#" style="color:var(--accent-2);text-decoration:none">‹ Рахунки</a>'
              '<span class="topbar-spacer"></span><button class="btn btn-ghost btn-sm">Редагувати</button></div>'
              '<div class="card-pad"><div class="stat-label">Депозит березень · баланс</div>'
              f'<div class="stat-value" style="font-size:28px"><span data-amount="30000" data-asset=\'{UAH}\'></span></div>'
              '<p class="ref-caption">Назад повертає на ту саму позицію списку.</p></div></div>')
    box = lambda label, h="": f'<div class="card card-pad" style="min-height:{h or "64px"}"><span class="stat-label">{label}</span></div>'
    layouts = (
        '<div class="ref-scroll"><div class="page page-list" style="width:1000px;padding:var(--sp-3)"><div class="page-stack">'
        '<div class="toolbar"><div class="toolbar-filters"><button class="btn btn-soft btn-sm">Тег</button></div>'
        '<div class="toolbar-actions"><button class="btn btn-primary btn-sm">Новий рахунок</button></div></div>'
        + box("Список або дерево на всю ширину (до 1440 px); від 880 px рядки табличні", "120px") + '</div></div></div>'
    )
    two = (
        '<div class="ref-scroll"><div class="page page-detail" style="width:1000px;padding:var(--sp-3)">'
        '<aside class="detail-aside">' + box("Бічна колонка: факти й дії", "160px") + '</aside>'
        '<div class="detail-main">' + box("Основна колонка: реєстр, проведення, історія", "220px") + '</div></div></div>'
    )
    narrow = (
        '<div class="ref-scroll"><div class="page page-detail" style="width:760px;padding:var(--sp-3)">'
        '<aside class="detail-aside">' + box("Факти й дії — зверху", "100px") + '</aside>'
        '<div class="detail-main">' + box("Основна колонка — під ними", "140px") + '</div></div></div>'
    )
    formp = (
        '<div class="ref-scroll"><div class="page page-form" style="width:1000px;padding:var(--sp-3)"><div class="page-stack">'
        + box("Форма: до 760 px, по центру", "120px") + '</div></div></div>'
    )
    column = (
        '<div class="ref-scroll"><div class="page page-list" style="width:1272px;padding:var(--sp-3)"><div class="has-filter-column">'
        '<aside class="filter-panel" aria-label="Фільтри"><div class="filter-panel-head"><h2>Фільтри</h2><button class="btn btn-ghost btn-sm" type="button">Скинути</button></div>'
        + box("Секції фільтрів: 272 px", "200px").replace('class="card card-pad"', 'class="card card-pad" style="box-shadow:none"') + '</aside>'
        '<div class="list-area"><div class="toolbar"><div class="toolbar-filters"></div><div class="toolbar-actions"><button class="btn btn-primary btn-sm">Нова операція</button></div></div>'
        + box("Чипи активних фільтрів і список: від 880 px рядки табличні", "160px") + '</div></div></div></div>'
    )
    return (group("Список: весь рядок веде до деталей", lst) + group("Деталі: шлях назад, дії праворуч", detail)
            + group("Розкладка «список» (.page-list): панель на ширину списку, фільтри на початку, дії в кінці", layouts)
            + group("Розкладка «список» з колонкою фільтрів (.has-filter-column) від сторінки 1176 px: колонка 272 px, список поруч; вужче колонки немає, фільтри відкриває «Фільтри» у шторці", column)
            + group("Розкладка «деталі» (.page-detail) від сторінки 788 px: бічна колонка праворуч, перша в DOM", two)
            + group("Розкладка «деталі» вужче 788 px: одна колонка, факти першими", narrow)
            + group("Розкладка «форма» (.page-form): 760 px", formp))


def form():
    body = ('<form class="card card-pad ref-stack" style="max-width:420px" onsubmit="return false">'
            '<div class="field"><label>Назва гаманця</label><input class="input is-error" value=""><span class="field-error">Вкажіть назву гаманця</span></div>'
            '<div class="field"><label>Код запрошення</label><input class="input is-error mono" value="ABCD1234EFGH">'
            '<span class="field-error">Запрошення прострочене — попросіть новий код</span></div>'
            '<div class="toast toast-err" style="max-width:none"><span class="toast-mark">!</span><div class="toast-body"><b>Не вдалося приєднатися</b>'
            '<span>Помилка без поля показується над кнопками форми.</span></div></div>'
            '<div class="ref-row" style="justify-content:flex-end"><button class="btn btn-ghost">Скасувати</button><button class="btn btn-primary">Приєднатися</button></div></form>')
    rules = ('<ul class="ref-caption" style="margin:0;padding-left:18px;max-width:560px">'
             '<li>Підпис над полем; перевірка при виході з поля і при надсиланні.</li>'
             '<li>Помилка API з кодом, що стосується поля (напр. <code>InviteExpired</code> → «Код запрошення»), показується під полем.</li>'
             '<li>Інша помилка — над кнопками форми; одна основна дія праворуч.</li></ul>')
    layout = ('<div class="ref-scroll"><div class="page page-form" style="width:1000px;padding:var(--sp-3)"><div class="card card-pad">'
              '<span class="stat-label">Сторінка-форма («Профіль», «Налаштування») — .page-form, до 760 px по центру</span></div></div></div>')
    return group("Форма з перевіркою і помилкою API", body) + group("Правила", rules) + group("Сторінка-форма", layout)


def destructive():
    body = ('<div class="ref-frame"><div class="modal" role="alertdialog" aria-labelledby="del">'
            '<div class="modal-head"><h2 id="del">Видалити гаманець «Домашній»?</h2></div>'
            '<div class="modal-body ref-stack" style="max-width:none">'
            '<p style="margin:0;color:var(--text-2)">Усі рахунки, операції та налаштування гаманця буде видалено назавжди для всіх учасників. Скасувати це неможливо.</p>'
            '<div class="field"><label>Щоб підтвердити, введіть назву гаманця</label>'
            '<input class="input" data-confirm-input placeholder="Домашній"></div></div>'
            '<div class="modal-foot"><span style="flex:1"></span><button class="btn btn-ghost">Скасувати</button>'
            '<button class="btn btn-danger" data-confirm-button disabled>Видалити назавжди</button></div></div></div>')
    note = ('<p class="ref-caption" style="max-width:560px">Зворотні дії (деактивувати рахунок) — звичайне підтвердження. '
            'Незворотні (видалити гаманець, прибрати учасника) — кнопка вмикається лише після введення точної назви об\'єкта.</p>')
    return group("Незворотна дія: підтвердження введенням назви", body) + note


def states():
    known = ('<div class="toast toast-err" style="max-width:none"><span class="toast-mark">!</span><div class="toast-body"><b>Гаманець не знайдено</b>'
             '<span>Можливо, його видалили або вас прибрали з учасників.</span></div></div>')
    unknown = ('<div class="toast toast-err" style="max-width:none"><span class="toast-mark">!</span><div class="toast-body"><b>Щось пішло не так</b>'
               '<span>Спробуйте ще раз. Якщо повториться — повідомте ідентифікатор <span class="request-id">7d03d0f9-8915-48cc-95d6-061b16243243</span></span></div></div>')
    table = ('<table style="border-collapse:collapse;font-size:13.5px"><tr><th style="text-align:left;padding:4px 12px 4px 0">Код <code>error</code></th><th style="text-align:left">Текст</th></tr>'
             '<tr><td class="mono" style="padding:4px 12px 4px 0">WalletNotFound</td><td>Гаманець не знайдено</td></tr>'
             '<tr><td class="mono" style="padding:4px 12px 4px 0">InviteExpired</td><td>Запрошення прострочене — попросіть новий код</td></tr>'
             '<tr><td class="mono" style="padding:4px 12px 4px 0">NotWalletOwner</td><td>Це може зробити лише власник гаманця</td></tr>'
             '<tr><td class="mono" style="padding:4px 12px 4px 0">(невідомий)</td><td>Щось пішло не так + ідентифікатор запиту</td></tr></table>')
    more = ('<div class="ref-row" style="justify-content:center"><button class="btn btn-ghost">Показати ще</button></div>'
            '<p class="ref-caption">Списки догружаються кнопкою «Показати ще» (keyset-сторінки), без номерів сторінок; '
            'під час догрузки кнопка показує стан завантаження.</p>')
    link = '<p class="ref-caption">Порожній стан, скелетон і помилку списку див. у <a href="../components/states.html">компоненті станів</a>.</p>'
    return (group("Відома помилка API — текст за кодом", known) + group("Невідома помилка — загальний текст і ідентифікатор", unknown) +
            group("Тексти помилок за кодом (приклад)", table) + group("Догрузка списку", more) + link)


def toasts():
    body = ('<div class="toast toast-ok" style="max-width:none"><span class="toast-mark">✓</span><div class="toast-body"><b>Операцію збережено</b>'
            '<span>Mono Black · −810,74 ₴ · <a href="#" style="color:var(--accent-2)">Скасувати</a></span></div></div>')
    rules = ('<ul class="ref-caption" style="margin:0;padding-left:18px;max-width:560px">'
             '<li>Сповіщення — для завершених дій і фонових процесів; зникає через 5 с, помилки — лише вручну.</li>'
             '<li>Не для помилок перевірки форми: вони біля полів.</li>'
             '<li>Знизу праворуч на широкому екрані; над нижньою панеллю на телефоні.</li></ul>')
    return group("Підтвердження з можливістю скасувати", body) + group("Правила", rules)


PAGES = [
    ("list-detail", "Список → деталі", "Рядки ведуть на сторінку деталей; повернення відновлює позицію в списку.", list_detail),
    ("form", "Форма і перевірка", "Підпис над полем, перевірка при виході й надсиланні, помилки API за кодом — біля поля або над кнопками.", form),
    ("destructive", "Небезпечні дії", "Підтвердження називає наслідок; незворотні дії вимагають ввести назву об'єкта.", destructive),
    ("errors-states", "Помилки, стани, догрузка", "Помилки API показуються українською за кодом error, невідомі — загальним текстом з ідентифікатором запиту.", states),
    ("notifications", "Сповіщення", "Коли і як показувати тости.", toasts),
]

HEAD = """<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} — WalletState design system</title>
<link rel="stylesheet" href="../styles.css">
<link rel="stylesheet" href="../components/_ref.css">
</head>
<body class="ref">
"""

SCRIPT = """<script type="module">
import { renderAmounts } from "../components/amount.js";
renderAmounts();
for (const panel of document.querySelectorAll(".ref-panel")) {
  const input = panel.querySelector("[data-confirm-input]");
  const button = panel.querySelector("[data-confirm-button]");
  if (input && button) input.addEventListener("input", () => (button.disabled = input.value !== input.placeholder));
}
</script>
"""

for slug, title, note, fn in PAGES:
    body = fn()
    html = HEAD.format(title=title) + (
        f'<header class="ref-head"><a href="index.html">← Патерни</a><h1>{title}</h1><p>{note}</p></header>\n'
        f'<main class="ref-themes">\n'
        f'<section class="ref-panel" data-theme="light"><h2>Світла тема</h2>{body}</section>\n'
        f'<section class="ref-panel" data-theme="dark"><h2>Темна тема</h2>{body}</section>\n'
        f'</main>\n' + SCRIPT + '</body>\n</html>\n'
    )
    with open(os.path.join(OUT, f"{slug}.html"), "w") as f:
        f.write(html)

links = "".join(f'<a href="{s}.html">{t}<span>{n}</span></a>' for s, t, n, _ in PAGES)
index = HEAD.format(title="Патерни") + (
    '<header class="ref-head"><a href="../README.md">← Дизайн-система</a><h1>Патерни</h1>'
    '<p>Повторювані рішення, однакові в усіх фічах.</p></header>\n'
    f'<nav class="ref-index">{links}</nav>\n</body>\n</html>\n'
)
with open(os.path.join(OUT, "index.html"), "w") as f:
    f.write(index)
print(len(PAGES), "pattern pages + index")
