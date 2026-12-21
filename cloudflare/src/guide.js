// Port of app/guide.py: renders app/docs/user-guide.md (bundled at build time) as the
// Help page. Same small Markdown subset: headings, paragraphs, lists, bold, code, links.

import guideSource from "../../app/docs/user-guide.md";

const escapeHtml = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

function inline(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  return out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, href) => {
    if (!/^(https?:\/\/|#|\/)/.test(href)) return label;
    const ext = href.startsWith("http") ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<a href="${href}"${ext}>${label}</a>`;
  });
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function markdownToHtml(source) {
  const parts = [];
  const para = [];
  let listTag = "";
  const flushPara = () => {
    if (para.length) {
      parts.push(`<p>${inline(para.join(" "))}</p>`);
      para.length = 0;
    }
  };
  const closeList = () => {
    if (listTag) {
      parts.push(`</${listTag}>`);
      listTag = "";
    }
  };
  for (const raw of source.split(/\r\n|\r|\n/)) {
    const line = raw.replace(/\s+$/, "");
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const number = /^\s*\d+\.\s+(.*)$/.exec(line);
    if (heading) {
      flushPara();
      closeList();
      const level = heading[1].length;
      parts.push(`<h${level} id="${slug(heading[2])}">${inline(heading[2])}</h${level}>`);
    } else if (bullet || number) {
      flushPara();
      const tag = bullet ? "ul" : "ol";
      if (listTag !== tag) {
        closeList();
        parts.push(`<${tag}>`);
        listTag = tag;
      }
      parts.push(`<li>${inline((bullet || number)[1])}</li>`);
    } else if (!line.trim()) {
      flushPara();
      closeList();
    } else if (listTag && raw.startsWith("  ")) {
      const last = parts[parts.length - 1];
      parts[parts.length - 1] = `${last.slice(0, -"</li>".length)} ${inline(line.trim())}</li>`;
    } else {
      closeList();
      para.push(line.trim());
    }
  }
  flushPara();
  closeList();
  return parts.join("\n");
}

const PAGE = `<!DOCTYPE html>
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
`;

let cached = null;
export function renderGuide() {
  if (cached === null) cached = PAGE.replace("{body}", markdownToHtml(guideSource));
  return cached;
}
