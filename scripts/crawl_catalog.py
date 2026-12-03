"""Discover public, first-party timing product pages and datasheet links."""

import argparse
from collections import deque
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
from time import monotonic, sleep
from urllib.error import HTTPError, URLError
from urllib.parse import unquote, urldefrag, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree

from protego import Protego


USER_AGENT = "FastimeCatalog"
MAX_BYTES = 8 * 1024 * 1024
REDIRECTS = {301, 302, 303, 307, 308}
BRANDS = {
    "sitime": (
        {"sitime.com", "www.sitime.com"},
        ("https://www.sitime.com/products",),
    ),
    "microchip": (
        {"microchip.com", "www.microchip.com", "ww1.microchip.com"},
        ("https://www.microchip.com/en-us/products/clock-and-timing",
         "https://www.microchip.com/en-us/product/DSC1001"),
    ),
    "taitien": (
        {"taitien.com", "www.taitien.com"},
        ("https://www.taitien.com/",),
    ),
}


class ManualRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = []
        self.links = []
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        if tag in {"a", "iframe", "embed"}:
            attributes = dict(attrs)
            target = attributes.get("href") or attributes.get("src")
            if target:
                self.links.append(target)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)


class Crawler:
    def __init__(self, hosts, delay):
        self.hosts = hosts
        self.delay = delay
        self.opener = build_opener(ManualRedirects())
        self.robots = {}
        self.disabled_hosts = set()
        self.next_request = 0

    def permits_url(self, url):
        parsed = urlsplit(url)
        return (parsed.scheme == "https" and parsed.hostname in self.hosts
                and parsed.username is None and parsed.port in (None, 443))

    def robots_for(self, url):
        origin = "https://" + urlsplit(url).hostname
        if origin not in self.robots:
            try:
                _, _, text = self.fetch(origin + "/robots.txt", check_robots=False)
                self.robots[origin] = Protego.parse(text)
            except HTTPError as error:
                if error.code not in (404, 410):
                    self.disabled_hosts.add(urlsplit(origin).hostname)
                    raise
                self.robots[origin] = Protego.parse("")
        return self.robots[origin]

    def fetch(self, url, *, check_robots=True, binary=False, byte_limit=MAX_BYTES):
        for _ in range(6):
            if not self.permits_url(url):
                raise ValueError("URL is outside the brand's official HTTPS hosts")
            host = urlsplit(url).hostname
            if host in self.disabled_hosts:
                raise ValueError("host paused after a connection or rate-limit error")
            delay = self.delay
            if check_robots:
                rules = self.robots_for(url)
                if not rules.can_fetch(url, USER_AGENT):
                    raise ValueError("robots.txt disallows this path")
                rate = rules.request_rate(USER_AGENT)
                if rate and rate.requests:
                    delay = max(delay, rate.seconds / rate.requests)
                delay = max(delay, rules.crawl_delay(USER_AGENT) or 0)
            sleep(max(0, self.next_request - monotonic()))
            try:
                with self.opener.open(Request(url, headers={"User-Agent": USER_AGENT}), timeout=15) as response:
                    content = response.read(byte_limit + 1)
                    if len(content) > byte_limit:
                        raise ValueError("response exceeds the discovery size limit")
                    content_type = response.headers.get_content_type()
                    if binary:
                        return url, content_type, content
                    charset = response.headers.get_content_charset() or "utf-8"
                    return url, content_type, content.decode(charset, errors="replace")
            except HTTPError as error:
                location = error.headers.get("Location")
                if error.code in REDIRECTS and location:
                    url = urldefrag(urljoin(url, location))[0]
                    continue
                if error.code in (429, 503):
                    self.disabled_hosts.add(host)
                raise
            except (URLError, TimeoutError):
                self.disabled_hosts.add(host)
                raise
            finally:
                self.next_request = monotonic() + delay
        raise ValueError("too many redirects")


def is_catalog_url(brand, url):
    path = unquote(urlsplit(url).path).lower().rstrip("/")
    if brand == "microchip":
        return bool(re.search(r"/products/.*(clock|timing|oscillat)|/product/(dsc|dsa|pl|zl|sy)", path))
    return bool(re.search(r"(^$|/products?(/|$)|oscillat|crystals?|frequency|timing|tcxo|vcxo|ocxo)", path))


def is_datasheet_url(url):
    path = unquote(urlsplit(url).path).lower()
    return path.endswith(".pdf") or "/datasheet/" in path


def discover(brand, extra_seeds, limit, delay):
    hosts, standard_seeds = BRANDS[brand]
    crawler = Crawler(hosts, delay)
    seeds = extra_seeds or standard_seeds
    pending = deque()
    seen = set()
    pages, errors = [], []

    def queue(url, kind):
        url = urldefrag(url)[0]
        try:
            permitted = crawler.permits_url(url)
        except ValueError:
            return
        if permitted and url not in seen and len(seen) < 20 * limit:
            seen.add(url)
            pending.append((url, kind))

    for url in seeds:
        if not crawler.permits_url(url):
            raise ValueError("seed must use an official HTTPS host: " + url)
        queue(url, "page")

    for host in sorted({urlsplit(url).hostname for url in seeds}):
        site = "https://" + host
        try:
            for sitemap in crawler.robots_for(site).sitemaps:
                queue(urljoin(site, sitemap), "sitemap")
        except (OSError, ValueError) as error:
            errors.append({"url": site + "/robots.txt", "error": str(error)})

    visited = 0
    while pending and visited < limit:
        requested_url, kind = pending.popleft()
        visited += 1
        try:
            url, content_type, content = crawler.fetch(requested_url)
            if kind == "sitemap":
                root = ElementTree.fromstring(content)
                is_index = root.tag.rsplit("}", 1)[-1] == "sitemapindex"
                for location in root.findall(".//{*}loc"):
                    target = (location.text or "").strip()
                    if is_index or is_catalog_url(brand, target):
                        queue(target, "sitemap" if is_index else "page")
                continue
            if content_type not in {"text/html", "application/xhtml+xml"}:
                continue
            page = Page()
            page.feed(content)
            docs = set()
            for link in page.links:
                try:
                    target = urldefrag(urljoin(url, link))[0]
                    if not crawler.permits_url(target):
                        continue
                    if is_datasheet_url(target):
                        docs.add(target)
                    elif is_catalog_url(brand, target):
                        queue(target, "page")
                except ValueError:
                    continue
            pages.append({"url": url, "title": " ".join("".join(page.title).split()),
                          "document_candidates": sorted(docs)})
        except (OSError, ValueError, LookupError, ElementTree.ParseError) as error:
            errors.append({"url": requested_url, "error": str(error)})
    return {"brand": brand, "pages": pages, "errors": errors,
            "pending_pages": len(pending), "attempted_urls": visited}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--brand", choices=BRANDS)
    parser.add_argument("--seed", action="append", default=[], help="Override discover entry points for one brand")
    parser.add_argument("--limit", type=int, default=35, help="Maximum queued pages per brand to attempt")
    parser.add_argument("--delay", type=float, default=1.5, help="Minimum interval in seconds between requests")
    args = parser.parse_args()
    if args.limit < 1 or not 1 <= args.delay <= 3600:
        parser.error("--limit must be positive and --delay must be between 1 and 3600 seconds")
    if args.seed and not args.brand:
        parser.error("--seed requires --brand")
    try:
        brands = [discover(brand, args.seed, args.limit, args.delay) for brand in ([args.brand] if args.brand else BRANDS)]
    except ValueError as error:
        parser.error(str(error))
    for result in brands:
        print(f"{result['brand']}: {len(result['pages'])} pages, {len(result['errors'])} errors, "
              f"{result['pending_pages']} queued URLs left", file=sys.stderr)
        if result["errors"]:
            print(result["errors"][0]["error"], file=sys.stderr)
    json.dump({"fetched_at": datetime.now(timezone.utc).isoformat(), "brands": brands}, sys.stdout, ensure_ascii=False, indent=2)
    print()
    return 0 if brands and all(result["pages"] for result in brands) else 1


if __name__ == "__main__":
    raise SystemExit(main())
