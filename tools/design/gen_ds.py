import importlib.util
import json
import os
import re
import shutil
import sys

import datetime
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
OUT = sys.argv[1]
SHA = subprocess.check_output(["git", "-C", REPO, "rev-parse", "--short", "HEAD"], text=True).strip()
NOW = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
P = os.path.join(OUT, "project")


def load(name, path):
    sys.argv = [path, REPO]
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


comp = load("gen_components", os.path.join(HERE, "gen_components.py"))


def write(rel, text):
    path = os.path.join(P, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(text)


read = lambda rel: open(os.path.join(REPO, rel)).read()


def require(names, known, what, where):
    missing = [n for n in names if n not in known]
    if missing:
        sys.exit(f"gen_ds.py: no {what} for {', '.join(missing)}. Add it to {where} in tools/design/gen_ds.py.")


# ---------- tokens.json ----------
USAGE = {
    "bg": "Page background.", "bg-sunken": "Sidebar, bottom bar and sunken areas.",
    "surface": "Cards, inputs, menus, dialogs.", "surface-2": "Hover rows, secondary fills.",
    "surface-hi": "Pressed and selected neutral fills, skeleton highlight.",
    "border": "Hairlines between rows and around cards.", "border-hi": "Stronger borders: hovered controls, dashed frames.",
    "scrim": "Overlay behind dialogs.", "text": "Primary text on any surface.", "text-2": "Secondary text: labels, sub-lines.",
    "text-3": "Tertiary text: hints, captions, placeholders.", "accent": "Primary actions, focus ring, active indicators.",
    "accent-2": "Accent text on surfaces and accent-soft; primary hover.", "accent-text": "Text on accent and danger fills.",
    "accent-soft": "Selected navigation and tree rows.", "accent-ghost": "Focus ring halo and selection.",
    "knob": "Switch knob.", "pos": "Incoming amounts, gains.", "pos-soft": "Positive pill background.",
    "neg": "Outgoing amounts where direction matters, errors, danger buttons.", "neg-soft": "Negative pill background.",
    "warn": "Warnings, expense category icons.", "warn-soft": "Warning backgrounds.", "crypto": "Crypto asset marks.",
    "chart-income": "Income series in charts; never for text.", "chart-expenses": "Expense series in charts; never for text.",
    "chart-invested": "Money put into assets in charts; never for text.", "chart-deposits": "Money put on deposits in charts; never for text.",
    "chart-line": "Line and area of a single series in charts; never for text.",
    **{f"chart-part-{n}": f"Slice {n} of a ring, by rank; never for text." for n in range(1, 9)},
}
color_tokens = re.findall(r"--([\w-]+):\s*light-dark\(([^;]+)\);", read("design/tokens/colors.css"))
require([name for name, _ in color_tokens], USAGE, "usage text", "USAGE")
colors = []
for name, value in color_tokens:
    light, dark = re.findall(r"oklch\([^)]*\)", value)
    colors.append({"name": name, "value": {"light": light, "dark": dark}, "usage": USAGE[name]})

spacing_src = read("design/tokens/spacing.css")
spacing = [{"name": f"sp-{n}", "value": v, "usage": u} for n, v, u in [
    ("1", "4px", "Icon gaps."), ("2", "8px", "Tight gaps, chip padding."), ("3", "12px", "Control gaps."),
    ("4", "16px", "Default gap, phone page padding."), ("5", "20px", "Grid gap."), ("6", "24px", "Card and dialog padding."),
    ("7", "32px", "Page padding on wide screens."), ("8", "44px", "Section spacing."), ("9", "64px", "Empty-state padding.")]]
radius = [{"name": f"r-{n}", "value": v, "usage": u} for n, v, u in [
    ("xs", "6px", "Menu items, tooltips, skeleton bars."), ("sm", "9px", "Buttons, inputs, tree rows."),
    ("md", "13px", "Menus, toasts, small cards."), ("lg", "18px", "Cards, panels."), ("xl", "26px", "Dialogs, auth card.")]]
shadow = [{"name": n, "value": re.search(rf"--{n}:\s*([^;]+);", spacing_src).group(1), "usage": u} for n, u in [
    ("shadow-sm", "Buttons, segmented on-state, knob."), ("shadow-md", "Menus, toasts, tooltips."), ("shadow-lg", "Dialogs, floating button.")]]

tokens = {
    "name": "WalletState", "version": 1,
    "meta": {"source": "github", "repo": "walletstate/walletstate", "ref": f"main@{SHA}",
             "paths": {"tokens": ["design/tokens/colors.css", "design/tokens/typography.css", "design/tokens/spacing.css"],
                       "docs": ["design/README.md", "design/glossary.md", "design/components/", "design/patterns/", "design/shell/", "design/brand/"]},
             "synced": NOW[:10]},
    "color": {"themes": [{"id": "light", "name": "Світла"}, {"id": "dark", "name": "Темна"}], "tokens": colors},
    "type": {
        "fonts": [],
        "families": {"ui": "\"IBM Plex Sans\", ui-sans-serif, system-ui, sans-serif",
                     "mono": "\"IBM Plex Mono\", ui-monospace, \"SF Mono\", Menlo, monospace"},
        "groups": [
            {"name": "Інтерфейс", "family": "ui", "styles": [
                {"name": "page-title", "fontSize": "21px", "lineHeight": 1.25, "fontWeight": 700, "letterSpacing": "-0.025em", "sample": "Головна", "usage": "Page title in the top bar."},
                {"name": "section-title", "fontSize": "15px", "lineHeight": 1.3, "fontWeight": 700, "letterSpacing": "-0.01em", "sample": "Останні операції", "usage": "Card and section headings."},
                {"name": "dialog-title", "fontSize": "18px", "lineHeight": 1.3, "fontWeight": 700, "letterSpacing": "-0.02em", "sample": "Новий рахунок", "usage": "Dialog headings."},
                {"name": "body", "fontSize": "15px", "lineHeight": 1.5, "fontWeight": 400, "letterSpacing": "-0.006em", "sample": "Тут з'являться витрати, доходи й перекази.", "usage": "Default text."},
                {"name": "row-title", "fontSize": "14.5px", "lineHeight": 1.4, "fontWeight": 600, "sample": "Сільпо", "usage": "List row titles."},
                {"name": "caption", "fontSize": "12.5px", "lineHeight": 1.4, "fontWeight": 400, "sample": "Продукти · Mono Black", "usage": "Row sub-lines, hints."},
                {"name": "overline", "fontSize": "12px", "lineHeight": 1.3, "fontWeight": 600, "letterSpacing": "0.08em", "sample": "РАЗОМ", "usage": "Stat labels, menu group labels (uppercase)."}]},
            {"name": "Цифри", "family": "mono", "styles": [
                {"name": "stat", "fontSize": "30px", "lineHeight": 1.05, "fontWeight": 700, "letterSpacing": "-0.03em", "sample": "405 249,12 ₴", "usage": "Large totals."},
                {"name": "amount", "fontSize": "14.5px", "lineHeight": 1.4, "fontWeight": 600, "letterSpacing": "-0.02em", "sample": "−810,74 ₴", "usage": "Amounts in rows and tables."},
                {"name": "code", "fontSize": "12px", "lineHeight": 1.4, "fontWeight": 400, "sample": "7d03d0f9-8915", "usage": "Request ids, invite codes, tickers."}]}]},
    "spacing": {"tokens": spacing},
    "radius": {"tokens": radius},
    "shadow": {"tokens": shadow},
}
write("tokens.json", json.dumps(tokens, ensure_ascii=False, indent=2) + "\n")

# ---------- bundle.css: product styles + tokens the generated tokens.css does not carry ----------
# fonts.css points to ../fonts/, which from components/ is project/fonts/.
shutil.copytree(os.path.join(REPO, "design/fonts"), os.path.join(P, "fonts"), dirs_exist_ok=True,
                ignore=shutil.ignore_patterns("README.md"))
extra = "/* WalletState components — mirrored from design/tokens/{fonts,components,app-shell,base}.css. */\n" + \
    read("design/tokens/fonts.css") + """:root {
  --ring: 0 0 0 3px var(--accent-ghost);
  --track-tight: -0.03em; --track-snug: -0.02em; --track-body: -0.006em; --track-caps: 0.08em;
"""
for line in read("design/tokens/layout.css").splitlines():
    m = re.match(r"\s*(--[\w-]+:\s*[^;]+;)", line)
    if m:
        extra += f"  {m.group(1)}\n"
extra += "}\n"
base = read("design/tokens/base.css").replace("html, body { margin: 0; height: 100%; }", "")
bundle = extra + read("design/tokens/typography.css").split("/* helpers used across the system */")[1] + base + \
    read("design/tokens/components.css") + read("design/tokens/app-shell.css")
assert "</style" not in bundle.lower()
write("components/bundle.css", bundle)

# ---------- components ----------
AMOUNT_JS = """<script>
document.querySelectorAll("[data-amount]").forEach(function (el) {
  var a = JSON.parse(el.dataset.asset), v = el.dataset.amount.trim(), neg = v[0] === "-", abs = v.replace(/^[-+]/, "");
  var scale = a.scale != null ? a.scale : (a.type === "crypto" ? 8 : 2);
  var fmt = function (d) { return (neg ? "\\u2212" : "") + new Intl.NumberFormat("uk-UA", {minimumFractionDigits: d, maximumFractionDigits: d}).format(abs) + "\\u00a0" + (a.symbol || a.ticker); };
  var stored = (abs.split(".")[1] || "").replace(/0+$/, "").length;
  el.textContent = fmt(scale); el.classList.add("amount");
  if (el.dataset.direction === "true") el.classList.add(neg ? "amount-neg" : "amount-pos");
  if (stored > scale) { el.dataset.full = fmt(stored); el.tabIndex = 0; }
});
</script>"""

CARD = {  # slug -> (Component, group, height)
    "button": ("Button", "Actions", 420), "icon-button": ("IconButton", "Actions", 110),
    "input": ("Input", "Inputs", 470), "select": ("Select", "Inputs", 380), "checkbox-switch": ("Checkbox", "Inputs", 200),
    "tag-input": ("TagInput", "Inputs", 230), "tag-filter": ("TagFilter", "Inputs", 300), "filter-panel": ("FilterPanel", "Inputs", 900), "icon-picker": ("IconPicker", "Inputs", 150), "zone-picker": ("ZonePicker", "Inputs", 460),
    "chip-pill": ("ChipPill", "Display", 210), "tag": ("Tag", "Display", 90), "card": ("Card", "Display", 220),
    "list-row": ("ListRow", "Display", 260), "tree": ("Tree", "Display", 330), "amount": ("Amount", "Display", 160),
    "tabs": ("Tabs", "Navigation", 170), "menu": ("Menu", "Navigation", 380),
    "auth-card": ("AuthCard", "Layout", 520),
    "dialog": ("Dialog", "Feedback", 380), "toast": ("Toast", "Feedback", 270), "states": ("States", "Feedback", 760),
    "catalogue-parts": ("CatalogueParts", "Screens", 720), "entry-parts": ("EntryParts", "Screens", 720),
    "report-parts": ("ReportParts", "Screens", 620), "deposit-parts": ("DepositParts", "Screens", 900),
    "payment-parts": ("PaymentParts", "Screens", 900), "share-parts": ("ShareParts", "Screens", 620), "totals-parts": ("TotalsParts", "Screens", 980),
    "unsorted-parts": ("UnsortedParts", "Screens", 980), "access-parts": ("AccessParts", "Screens", 900),
    "price-job-parts": ("PriceJobParts", "Screens", 900), "chart-parts": ("ChartParts", "Screens", 980),
    "dashboard-parts": ("DashboardParts", "Screens", 980),
}
require([slug for slug, *_ in comp.PAGES], CARD, "card (component, group, height)", "CARD")
for slug, title, note, fn in comp.PAGES:
    name, group, height = CARD[slug]
    body = fn()
    write(f"components/{name}/preview.html",
          f'<!-- @dsCard group="{group}" height={height} -->\n<div style="padding:16px;background:var(--bg);color:var(--text)">{body}</div>\n{AMOUNT_JS}\n')
    ref = f"design/components/{slug}.html"
    write(f"components/{name}/README.md",
          f"# {name}\n\n{note}\n\n- Classes: see `components/bundle.css` (mirrored from `design/tokens/components.css`).\n"
          f"- Reference with every variant and state in both themes: `{ref}` in the repository.\n"
          "- Static rendition: WalletState components are CSS classes implemented in the Angular app; there is no JS bundle.\n")

shell = read("design/shell/app.html")
shell_body = shell[shell.index('<div class="app">'):shell.index("<template")]
symbols = shell[shell.index("<svg width=\"0\""):shell.index("</svg>") + 6]
write("components/AppShell/preview.html",
      '<!-- @dsCard group="Layout" height=560 width=1200 page -->\n<div style="height:560px">' + symbols + shell_body + "</div>\n")
write("components/AppShell/README.md",
      "# AppShell\n\nThe application frame: sidebar from 1024px, icon rail from 768px, bottom bar with a floating "
      "«Нова операція» below 768px; wallet switcher, global «Нова операція», user menu with theme (system / light / dark).\n\n"
      "- Interactive reference with menus and theme choice: `design/shell/app.html`; three layouts: `design/shell/index.html`.\n")

# ---------- README (brand book) and glossary section ----------
readme = f"""# WalletState

Особисті фінанси й інвестиції в одному гаманці. Ця дизайн-система — опублікований вигляд папки `design/`
репозиторію `walletstate/walletstate` (гілка `main`, {SHA}). **Джерело правди — репозиторій**: токени,
компоненти й тексти змінюються там, а тут оновлюються, коли власник публікує копію; якщо щось тут і в репо розходиться, правий репо.

## Принципи

- **Спокійно й точно.** Нейтральні поверхні, один акцентний синій, колір несе зміст (дохід, витрата, помилка), а не прикрасу.
- **Цифри — головні.** Суми й підсумки моноширинним IBM Plex Mono з табличними цифрами; текст — IBM Plex Sans.
- **Одна дія на екран.** Основна кнопка одна; решта — ghost або soft.
- **Українською, просто.** Терміни зі словника, регістр як у реченні, кнопки — дієслова до трьох слів.
- **Доступно.** Текст ≥ 4,5:1 в обох темах, видиме кільце фокусу, ціль натиску ≥ 40px.

## Логотип

Складена W, у якої остання грань піднімається вище. Файли — `design/brand/` у репо. На плитці `accent` → `accent-2`
знак має колір `accent-text`; грані через одну — 55% непрозорості. В одному кольорі замість другого тону — проміжки
між гранями. Знак не перемальовувати, не нахиляти й не фарбувати в інші кольори.

## Кольори

Кожен токен має значення для світлої й темної теми (у репо — `light-dark()`); тема йде за системою, поки користувач не обере її в меню.

- Поверхні: `bg` → `bg-sunken` (навігація) → `surface` (картки, поля) → `surface-2` (hover) → `surface-hi` (вибране, натиснуте).
- Текст: `text` основний, `text-2` підписи, `text-3` підказки (усі ≥ 4,5:1 на поверхнях).
- Акцент: `accent` — основні дії й фокус; `accent-2` — акцентний текст; `accent-soft` — вибрані рядки навігації й дерева.
- Зміст: `pos` — надходження, `neg` — витрати там, де важливий напрямок, і помилки; `warn` — попередження; `crypto` — позначки крипти.
- Суми в балансах — нейтральні (`text`); колір лише в списках рухів і підсумках, де напрямок — суть.

## Типографіка

IBM Plex Sans (інтерфейс) і IBM Plex Mono (цифри, тікери, коди), файли в `fonts/`. Стилі — у розділі Typography:
`page-title` 21px, `section-title` 15px, `body` 15px/1.5, `row-title` 14.5px, `caption` 12.5px, `overline` 12px великими літерами;
цифри — `stat` 30px, `amount` 14.5px, `code` 12px.

## Простір і форма

Сітка 4px (`sp-1` … `sp-9`). Радіуси м'які: `r-sm` для кнопок і полів, `r-lg` для карток, `r-xl` для діалогів.
Тіні лише для того, що над сторінкою: `shadow-md` меню й тости, `shadow-lg` діалоги й плаваюча кнопка.

## Суми

Формат uk-UA: нерозривний пробіл між тисячами, кома, далі символ або тікер. Фіат показує рівно `scale` знаків після коми;
інші активи — до `scale` знаків без нулів у кінці. Справжній мінус «−». Повна збережена точність — при наведенні або фокусі.

| Значення | Актив | Показ |
| --- | --- | --- |
| −1234.5 | ₴, scale 2 | −1 234,50 ₴ |
| 0.00566289 | BTC, без символу | 0,00566289 BTC |
| 1.306285140000000000 | ETH, scale 18 | 1,30628514 ETH |
| 1234567.891 | $ | 1 234 567,89 $ (наведіть: 1 234 567,891 $) |

## Каркас

Головна, Операції, Рахунки, Категорії, Об'єкти, Активи, Аналітика, Імпорт, Налаштування; перемикач гаманців угорі;
«Нова операція» — глобальна дія. ≥ 1024px бічна панель, 768–1023px смуга іконок, < 768px нижня панель (Головна,
Операції, Рахунки, Аналітика; решта — у меню користувача)
і плаваюча «Нова операція». Див. компонент AppShell.

## Патерни

- **Список → деталі:** увесь рядок веде до деталей; назад повертає на ту ж позицію.
- **Форми:** підпис над полем, перевірка при виході й надсиланні; помилка API за кодом — біля свого поля, інакше над кнопками.
- **Небезпечні дії:** підтвердження називає наслідок; незворотні — лише після введення назви об'єкта, кнопка `btn-danger`.
- **Стани списку:** порожньо (що це й перша дія), скелетон, помилка з повтором і ідентифікатором запиту.
- **Помилки:** українською за кодом `error`; невідомий код — «Щось пішло не так» + ідентифікатор запиту.
- **Догрузка:** кнопка «Показати ще», без номерів сторінок.
- **Сповіщення:** для завершених дій і фонових процесів; не для помилок перевірки.

## Іконки

Лінійні, 24×24, обведення 1.8, кінці округлені, колір — `currentColor` від тексту. Тільки сутності й дії, без декору.
"""
write("README.md", readme)
write("glossary.md", read("design/glossary.md").replace("# Словник і правила текстів", "# Словник", 1))

# ---------- cover ----------
cover = """<!-- @dsCard height=288 -->
<div class="ws-cover">
  <!--
    blocks: accent 288x176 (r-xl), accent-2 152x112 (r-lg), pos 120x64 (r-md), crypto 64x64 (r-md), surface-hi 152x56 (r-lg)
    arrangement: one tall accent slab bleeding off the top, satellites stepping down to the right on the 4px grid
    pattern: dot grid at sp-4 pitch over surface-hi and the ground — the system is mono figures on a 4px grid ("precise, technical, mono")
    scales: sp-2 gaps, sp-4 dot pitch, radii r-md / r-lg / r-xl
  -->
  <svg viewBox="0 0 960 288" width="960" height="288" aria-hidden="true">
    <rect class="b-accent r-xl" x="500" y="-40" width="288" height="216"/>
    <rect class="b-accent2 r-lg" x="796" y="24" width="152" height="112"/>
    <rect class="b-pos r-md" x="796" y="144" width="120" height="64"/>
    <rect class="b-crypto r-md" x="924" y="144" width="64" height="64"/>
    <rect class="b-hi r-lg" x="500" y="184" width="152" height="56"/>
    <g class="dots">DOTS</g>
  </svg>
  <div class="ws-name"><h1>WalletState</h1><p>Особисті фінанси й інвестиції в одному гаманці</p></div>
</div>
<style>
  .ws-cover { position: relative; width: 960px; height: 288px; background: var(--bg); overflow: hidden; font-family: var(--font-ui); }
  .ws-cover svg { position: absolute; inset: 0; }
  .b-accent { fill: var(--accent); } .b-accent2 { fill: var(--accent-2); } .b-pos { fill: var(--pos); }
  .b-crypto { fill: var(--crypto); } .b-hi { fill: var(--surface-hi); }
  .r-md { rx: var(--r-md); } .r-lg { rx: var(--r-lg); } .r-xl { rx: var(--r-xl); }
  .dots circle { fill: var(--border-hi); }
  .ws-name { position: absolute; left: 40px; bottom: 36px; max-width: 440px; }
  .ws-name h1 { margin: 0; font-size: 72px; line-height: .95; font-weight: 700; letter-spacing: -0.04em; color: var(--text); }
  .ws-name p { margin: 12px 0 0; font-size: 14px; color: var(--text-2); }
</style>
"""
dots = "".join(f'<circle cx="{x}" cy="{y}" r="1.6"/>' for x in range(676, 960, 16) for y in range(224, 288, 16))
write("components/Cover/preview.html", cover.replace("DOTS", dots))

# ---------- index ----------
index = {
    "v": 3, "layout": "files", "createdOnFiles": {"v": 1, "at": NOW},
    "title": "WalletState", "namespace": "WalletState", "libraries": [],
    "sections": {}, "groups": [], "assetGroups": {}, "blobs": {}, "docs": {"readme": "project/README.md", "sections": []},
    "lastChange": {"by": "Claude", "at": NOW, "via": f"Claude Code · walletstate/walletstate@{SHA}",
                   "note": "Initial system from design/ (tokens, 18 components, shell, patterns, glossary)."},
}
write("design-system.json", json.dumps(index, ensure_ascii=False, indent=2) + "\n")

files = sorted(os.path.relpath(os.path.join(d, f), OUT) for d, _, fs in os.walk(P) for f in fs)
print(json.dumps({f: f for f in files if f != "project/design-system.json"}, ensure_ascii=False))
