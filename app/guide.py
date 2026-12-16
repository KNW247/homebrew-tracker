"""Serve the user guide (app/docs/user-guide.md) as a page in the app.

The guide is plain Markdown so it also reads well on GitHub. This renders the small subset
it uses: headings, paragraphs, bullet and numbered lists, bold, inline code and links.
"""

from __future__ import annotations

import html
import re
from functools import lru_cache
from pathlib import Path

GUIDE_PATH = Path(__file__).resolve().parent / "docs" / "user-guide.md"

_LINK_RE = re.compile(r"\[([^\]]+)\]\(([^)\s]+)\)")
_BOLD_RE = re.compile(r"\*\*(.+?)\*\*")
_CODE_RE = re.compile(r"`([^`]+)`")


def _inline(text: str) -> str:
    out = html.escape(text, quote=True)
    out = _CODE_RE.sub(r"<code>\1</code>", out)
    out = _BOLD_RE.sub(r"<strong>\1</strong>", out)

    def link(match: re.Match[str]) -> str:
        label, href = match.group(1), match.group(2)
        if not (href.startswith(("http://", "https://", "#", "/"))):
            return label
        ext = ' target="_blank" rel="noopener noreferrer"' if href.startswith("http") else ""
        return f'<a href="{href}"{ext}>{label}</a>'

    return _LINK_RE.sub(link, out)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def markdown_to_html(source: str) -> str:
    parts: list[str] = []
    para: list[str] = []
    list_tag = ""

    def flush_para() -> None:
        if para:
            parts.append(f"<p>{_inline(' '.join(para))}</p>")
            para.clear()

    def close_list() -> None:
        nonlocal list_tag
        if list_tag:
            parts.append(f"</{list_tag}>")
            list_tag = ""

    for raw in source.splitlines():
        line = raw.rstrip()
        heading = re.match(r"^(#{1,4})\s+(.*)$", line)
        bullet = re.match(r"^\s*[-*]\s+(.*)$", line)
        number = re.match(r"^\s*\d+\.\s+(.*)$", line)
        if heading:
            flush_para()
            close_list()
            level = len(heading.group(1))
            text = heading.group(2)
            parts.append(f'<h{level} id="{_slug(text)}">{_inline(text)}</h{level}>')
        elif bullet or number:
            flush_para()
            tag = "ul" if bullet else "ol"
            if list_tag != tag:
                close_list()
                parts.append(f"<{tag}>")
                list_tag = tag
            parts.append(f"<li>{_inline((bullet or number).group(1))}</li>")  # type: ignore[union-attr]
        elif not line.strip():
            flush_para()
            close_list()
        elif list_tag and raw.startswith("  "):
            # A wrapped list item continues the previous one.
            parts[-1] = parts[-1][: -len("</li>")] + " " + _inline(line.strip()) + "</li>"
        else:
            close_list()
            para.append(line.strip())
    flush_para()
    close_list()
    return "\n".join(parts)


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>User Guide · Homebrew Competition Tracker</title>
  <link rel="icon" href="/static/favicon.svg" type="image/svg+xml" />
  <link rel="stylesheet" href="/static/styles.css" />
  <script>
    if (localStorage.getItem("hb_theme") === "light") document.documentElement.setAttribute("data-theme", "light");
  </script>
</head>
<body>
  <main class="guide">
    <p><a href="/">&larr; Back to the tracker</a></p>
    {body}
  </main>
</body>
</html>
"""


@lru_cache(maxsize=1)
def render_guide() -> str:
    try:
        source = GUIDE_PATH.read_text(encoding="utf-8")
    except OSError:
        source = "# User Guide\n\nThe user guide file is missing."
    return PAGE.replace("{body}", markdown_to_html(source))
