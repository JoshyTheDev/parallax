"""Static checks for the public site: local links, anchors, canonical/noindex and sitemap consistency.

Standard library only. Run from the repository root: python tests/site/check_static.py
Exit status 0 when every check passes, 1 otherwise.
"""
from __future__ import annotations

import re
import sys
import urllib.parse
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BASE = "https://joshythedev.github.io/parallax/"
SKIP_SCHEMES = ("http://", "https://", "mailto:", "tel:", "data:", "javascript:")


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.refs: list[str] = []
        self.ids: set[str] = set()
        self.names: set[str] = set()
        self.canonical: str | None = None
        self.robots: str = ""

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if "id" in a and a["id"]:
            self.ids.add(a["id"])
        if tag == "a" and "name" in a and a["name"]:
            self.names.add(a["name"])
        for key in ("href", "src"):
            if tag in ("a", "link", "script", "img", "source") and a.get(key):
                self.refs.append(a[key])
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical = a.get("href")
        if tag == "meta" and a.get("name") == "robots":
            self.robots = a.get("content", "")


def load(path: Path) -> Page:
    page = Page()
    page.feed(path.read_text(encoding="utf-8"))
    return page


def main() -> int:
    problems: list[str] = []
    pages = {p.name: p for p in ROOT.glob("*.html")}
    parsed = {name: load(p) for name, p in pages.items()}

    # Pages that route views through URL fragments in JavaScript; the smoke test checks those routes.
    def routes_by_hash(name: str) -> bool:
        text = pages[name].read_text(encoding="utf-8")
        sources = [text] + [
            (ROOT / src).read_text(encoding="utf-8")
            for src in parsed[name].refs
            if src.endswith(".js") and (ROOT / src).exists()
        ]
        return any(re.search(r"hashchange|location\.hash", t) for t in sources)

    hash_routed = {n for n in pages if routes_by_hash(n)}

    # 1. Local links, images and scripts resolve; fragments exist.
    for name, page in parsed.items():
        for ref in page.refs:
            if ref.startswith(SKIP_SCHEMES):
                continue
            target, _, fragment = ref.partition("#")
            if target == "":
                dest = ROOT / name
            else:
                clean = urllib.parse.unquote(target.split("?", 1)[0])
                dest = (ROOT / clean.lstrip("/")) if clean.startswith("/") else (ROOT / name).parent / clean
            if not dest.exists():
                problems.append(f"{name}: broken reference {ref}")
                continue
            if fragment and dest.suffix == ".html" and dest.name not in hash_routed:
                other = parsed.get(dest.name) or load(dest)
                if fragment not in other.ids and fragment not in other.names:
                    problems.append(f"{name}: missing anchor #{fragment} in {dest.name}")

    # 2. Indexing policy: public pages are indexable with a canonical URL and listed in the sitemap.
    sitemap = (ROOT / "sitemap.xml").read_text(encoding="utf-8")
    listed = set(re.findall(r"<loc>([^<]+)</loc>", sitemap))
    for name, page in parsed.items():
        noindex = "noindex" in page.robots
        url = BASE + ("" if name == "index.html" else name)
        if noindex:
            if url in listed:
                problems.append(f"{name}: noindex page listed in sitemap")
        else:
            if page.canonical != url:
                problems.append(f"{name}: canonical is {page.canonical!r}, expected {url!r}")
            if url not in listed:
                problems.append(f"{name}: indexable page missing from sitemap")
    for url in listed:
        if url.startswith(BASE) and not (ROOT / (url[len(BASE):] or "index.html")).exists():
            problems.append(f"sitemap lists missing file {url}")

    robots = (ROOT / "robots.txt").read_text(encoding="utf-8")
    if f"Sitemap: {BASE}sitemap.xml" not in robots:
        problems.append("robots.txt does not reference the sitemap")

    for line in problems:
        print("FAIL", line)
    print(f"checked {len(parsed)} HTML pages, {len(listed)} sitemap URLs: {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
