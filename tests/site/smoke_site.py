"""Browser smoke test for the public site. Requires Playwright with Chromium installed.

Usage: python tests/site/smoke_site.py http://127.0.0.1:8000/
Loads every page listed in sitemap.xml, fails on JavaScript errors or HTTP errors, checks
same-site links on each page resolve, and checks that every copy button copies its command.
Exit status 0 when all checks pass, 1 otherwise.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from urllib.parse import urljoin, urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def sitemap_paths(base: str) -> list[str]:
    urls = re.findall(r"<loc>([^<]+)</loc>", (ROOT / "sitemap.xml").read_text(encoding="utf-8"))
    prefix = "https://joshythedev.github.io/parallax/"
    return [base + u[len(prefix):] for u in urls if u.startswith(prefix)]


def main(base: str) -> int:
    base = base.rstrip("/") + "/"
    problems: list[str] = []
    checked_links: set[str] = set()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for url in sitemap_paths(base):
            ctx = browser.new_context(permissions=["clipboard-read", "clipboard-write"], reduced_motion="reduce")
            page = ctx.new_page()
            errors: list[str] = []
            page.on("pageerror", lambda e: errors.append(f"pageerror {e}"))
            page.on("console", lambda m: errors.append(f"console {m.text}") if m.type == "error" else None)
            bad: list[str] = []
            page.on("response", lambda r: bad.append(f"{r.status} {r.url}") if r.status >= 400 else None)

            resp = page.goto(url, wait_until="networkidle")
            if resp is None or resp.status >= 400:
                problems.append(f"{url}: HTTP {resp.status if resp else 'no response'}")
                ctx.close()
                continue
            for e in errors:
                problems.append(f"{url}: {e}")
            for b in bad:
                problems.append(f"{url}: {b}")

            # Same-site links resolve (checked once each).
            hrefs = page.eval_on_selector_all("a[href]", "els => els.map(e => e.getAttribute('href'))")
            for href in hrefs:
                target = urljoin(url, href)
                parsed = urlparse(target)
                if parsed.scheme not in ("http", "https") or not target.startswith(base):
                    continue
                key = target.split("#", 1)[0]
                if key in checked_links:
                    continue
                checked_links.add(key)
                r = ctx.request.get(key)
                if r.status >= 400:
                    problems.append(f"{url}: link {href} returned HTTP {r.status}")

            # Copy buttons copy the text of the command they name.
            buttons = page.locator("button.copy")
            button_count = buttons.count()
            for i in range(button_count):
                btn = buttons.nth(i)
                target_id = btn.get_attribute("data-copy")
                expected = page.evaluate(
                    "id => (document.getElementById(id) || {}).textContent || ''", target_id
                ).strip()
                if btn.is_visible():
                    btn.click()
                else:
                    # Buttons in collapsed panels: dispatch the click so the page's own handler runs.
                    btn.dispatch_event("click")
                page.wait_for_timeout(150)
                copied = page.evaluate("() => navigator.clipboard.readText()").strip()
                if not expected or copied != expected:
                    problems.append(f"{url}: copy button '{target_id}' copied {copied[:60]!r}")
            ctx.close()
            print(f"ok   {url} ({button_count} copy buttons)")
        browser.close()

    for line in problems:
        print("FAIL", line)
    print(f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/"))
