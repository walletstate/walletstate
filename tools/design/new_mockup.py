#!/usr/bin/env python3
"""Starts a feature's mockup in design/<feature>/ from the current app shell, or adds screens to it.

    python3 tools/design/new_mockup.py <feature> "<Назва>" --nav Рахунки list-1280="Список" list-phone-dark="Список, темна"

A screen's width and theme come from its name: phone, tablet or a number; "-dark" for the dark theme.
Existing pages and the README are never overwritten; mockup/index.html is rebuilt from the pages.
"""
import argparse
import html
import pathlib
import re
import sys

DESIGN = pathlib.Path(__file__).resolve().parents[2] / "design"


def size(slug):
    if "phone" in slug:
        return 390, 844
    if "tablet" in slug:
        return 900, 700
    width = re.search(r"(?:^|-)(\d{3,4})(?:-|$)", slug)
    return (int(width.group(1)) if width else 1280), 800


def cut(pattern, text, replacement=""):
    out, n = re.subn(pattern, replacement, text, flags=re.S)
    if not n:
        sys.exit(f"design/shell/app.html has changed, update {pathlib.Path(__file__).name}: no match for {pattern}")
    return out


def page(slug, title, nav):
    text = (DESIGN / "shell" / "app.html").read_text()
    text = cut(r"<template .*</template>\s*", text)
    text = cut(r"<script>.*</script>\s*", text)
    text = cut(r'\s*<div class="popover right" data-popover="user" hidden>.*?</button>\s*</div>\s*</div>(?=\s*</div>)', text)
    text = cut(r'\s*<div class="popover left" data-popover="wallet" hidden></div>', text)
    text = cut(r' data-toggle="\w+"', text)
    text = cut(r'(<div class="page">).*(</div>\s*</div>\s*</div>\s*<nav class="bottombar")',
               text, r"\1\n        <!-- Draw the screen here with the classes from design/components and design/patterns. -->\n      \2")
    text = cut(r'href="\.\./styles\.css"', text, 'href="../../styles.css"')
    text = cut(r"<style>.*?</style>", text, "<style>\nhtml, body { height: 100%; }\n</style>")
    text = cut(r"<title>.*?</title>", text, lambda _: f"<title>{html.escape(title)}</title>")
    text = cut(r'<html lang="uk">', text, f'<html lang="uk" data-theme="{"dark" if "dark" in slug.split("-") else "light"}">')
    text = cut(r'<div class="topbar-title">.*?</div>', text, lambda _: f'<div class="topbar-title"><h1>{html.escape(nav, quote=False)}</h1></div>')
    text = text.replace('class="navlink active"', 'class="navlink"')
    return re.sub(r'class="navlink"( href="#">(?:(?!</a>).)*<span>' + re.escape(html.escape(nav, quote=False)) + "</span>)",
                  r'class="navlink active" aria-current="page"\1', text)


def index(title, pages):
    frames = "\n".join(
        f'    <figure><figcaption>{name}</figcaption><iframe src="{slug}.html" width="{size(slug)[0]}" '
        f'height="{size(slug)[1]}" title="{name}"></iframe></figure>' for slug, name in pages)
    return f"""<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} — макет</title>
<link rel="stylesheet" href="../../styles.css">
<link rel="stylesheet" href="../../components/_ref.css">
<style>
  .frames {{ display: flex; flex-wrap: wrap; gap: var(--sp-6); padding: 0 var(--sp-7) var(--sp-9); align-items: flex-start; }}
  figure {{ margin: 0; }} figcaption {{ font-size: 12.5px; color: var(--text-2); margin-bottom: var(--sp-2); }}
  iframe {{ border: 1px solid var(--border-hi); border-radius: var(--r-md); background: var(--bg); }}
</style>
</head>
<body class="ref">
<header class="ref-head"><a href="../README.md">← {title}</a><h1>{title} — макет</h1>
<p>Кожен екран у фреймі своєї ширини. Статус і рішення — у README.</p></header>
<main class="frames">
{frames}
</main>
</body>
</html>
"""


def readme(title, change, pages):
    rows = "\n".join(f"| `mockup/{slug}.html` | {name}: TODO what it shows |" for slug, name in pages)
    return f"""# {title}

| | |
| --- | --- |
| Status | Draft |
| Mockup | `mockup/` — one static page per screen; `mockup/index.html` shows each in a frame of its own width |
| Change | `{change}` |

## Screens

| File | Screen |
| --- | --- |
{rows}

## Decisions shown in the mockups

- TODO

## Known gaps

- Sample data is made up.
- TODO states that are described in the spec and not drawn
"""


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("feature", help="folder name in design/, kebab-case")
    args.add_argument("title", help="Ukrainian title of the feature")
    args.add_argument("screens", nargs="+", metavar="name=Title")
    args.add_argument("--nav", default="Головна", help="navigation item the screens belong to")
    args.add_argument("--change", help="OpenSpec change; the feature name by default")
    a = args.parse_intermixed_args()
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", a.feature):
        sys.exit("feature must be kebab-case")
    screens = [s.partition("=") for s in a.screens]
    for slug, _, name in screens:
        if not name or slug == "index" or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", slug):
            sys.exit(f'screen "{slug}" must look like list-1280="Список"')

    folder = DESIGN / a.feature
    mockup = folder / "mockup"
    mockup.mkdir(parents=True, exist_ok=True)
    for slug, _, name in screens:
        path = mockup / f"{slug}.html"
        if path.exists():
            print(f"kept     {path.relative_to(DESIGN.parent)}")
        else:
            path.write_text(page(slug, name, a.nav))
            print(f"created  {path.relative_to(DESIGN.parent)}")

    order = [slug for slug, _, _ in screens]
    previous = mockup / "index.html"
    if previous.exists():
        framed = re.findall(r'<iframe src="([\w-]+)\.html"', previous.read_text())
        order = framed + [s for s in order if s not in framed]
    pages = [(s, re.search(r"<title>(.*?)</title>", (mockup / f"{s}.html").read_text()).group(1)) for s in order]
    previous.write_text(index(html.escape(a.title), pages))

    path = folder / "README.md"
    if path.exists():
        print("README.md kept: add the new screens to its table")
    else:
        path.write_text(readme(a.title, f"openspec/changes/{a.change or a.feature}", pages))
    print(f"open     python3 tools/serve-design.py 8766, then http://localhost:8766/{a.feature}/mockup/index.html")


main()
