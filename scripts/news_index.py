"""Embed the archive index and a script-independent first page in news.html."""
from html import escape
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def publish_index(rows):
    page = ROOT / "news.html"
    before, rest = page.read_text().split("<!-- news:start -->")
    _, after = rest.split("<!-- news:end -->")
    cards = []
    for row in rows[:10]:
        meta = " · ".join(row[k] for k in ("brand", "kind", "date") if row[k])
        cards.append(f'<article><small class="news-meta">{escape(meta)}</small>'
                     f'<h2><a href="{escape(row["url"])}">{escape(row["title"])}</a></h2></article>')
    index = [{k: row.get(k, "") for k in ("id", "brand", "kind", "date", "title", "summary", "url")}
             for row in rows]
    data = json.dumps(index, ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    content = '\n'.join(['<!-- news:start -->', '<div class="news-list">', *cards, '</div>',
                         f'<script id="news-index" type="application/json">{data}</script>',
                         '<!-- news:end -->'])
    directory = ROOT / "data/news"
    directory.mkdir(exist_ok=True)
    groups = {}
    for row in rows:
        paragraphs = row.get("body") or [row["summary"]]
        groups.setdefault(row["id"][0], {})[row["id"]] = paragraphs
    for key, group in groups.items():
        (directory / f"{key}.json").write_text(json.dumps(group, ensure_ascii=False))
    page.write_text(before + content + after)


if __name__ == "__main__":
    source = (ROOT / "data/manufacturer-news.js").read_text()
    publish_index(json.loads(source.split("=", 1)[1].strip().removesuffix(";")))
