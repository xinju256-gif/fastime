"""Build the storefront news archive from manufacturer listings and article pages."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from hashlib import sha256
import json
from news_index import publish_index
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit, urldefrag, urlencode
from urllib.request import Request, urlopen
from xml.etree import ElementTree
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".fastime-import" / "news"
CUTOFF = datetime.now().date().isoformat()
ORIGINS = {
    "Microchip": "https://www.microchip.com/en-us/about/media-center/news-release",
    "SiTime": "https://www.sitime.com/en_sitemap.xml",
    "Taitien": "https://www.taitien.com/post-sitemap.xml",
}
PRESS_ARCHIVES = ["https://news.sitime.com/press-releases/default.aspx",
                  "https://investor.sitime.com/news/default.aspx"]
HOSTS = {urlsplit(u).hostname for u in [*ORIGINS.values(),*PRESS_ARCHIVES]}


def get(url):
    if urlsplit(url).scheme != "https" or urlsplit(url).hostname not in HOSTS:
        raise ValueError("unexpected article origin")
    with urlopen(Request(url, headers={"User-Agent": "Fastime-Catalog/1.0"}), timeout=18) as response:
        if urlsplit(response.url).hostname not in HOSTS:
            raise ValueError("unexpected destination")
        return response.read()


def clean(text):
    return " ".join(text.split())


def listings():
    entries = {}
    for brand, url in ORIGINS.items():
        raw = get(url)
        if brand == "Microchip":
            soup = BeautifulSoup(raw, "lxml")
            for tr in soup.select("tr"):
                a = tr.select_one('.title-column a[href*="/about/news-releases/"]')
                date = tr.select_one(".date-column")
                if a and date:
                    stamp = datetime.strptime(clean(date.get_text()).replace(",", ""), "%B %d %Y").date().isoformat()
                    entries[a["href"]] = (brand, clean(a.get_text()), stamp, "原厂新闻")
        else:
            for node in ElementTree.fromstring(raw).findall("./{*}url/{*}loc"):
                link = urldefrag(node.text.strip())[0]
                path = urlsplit(link).path
                if brand == "SiTime" and not re.search(r"/company/(?:newsroom/(?:blog|press-release)|news)/[^/]+$", path):
                    continue
                if path in ("/news", "/company/news/blog"):
                    continue
                kind = "技术文章" if "/blog/" in path else "原厂新闻"
                entries[link] = (brand, "", "", kind)
            if brand == "Taitien":
                page = "https://www.taitien.com/news"
                visited = set()
                while page and page not in visited:
                    visited.add(page)
                    soup = BeautifulSoup(get(page), "lxml")
                    for item in soup.select(".blog-item"):
                        a = item.select_one("h2 a[href], h3 a[href], h4 a[href]")
                        if a:
                            target = urldefrag(urljoin(page, a["href"]))[0]
                            if urlsplit(target).hostname in HOSTS:
                                date = item.select_one('[itemprop="datePublished"]')
                                entries[target] = (brand, clean(a.get_text()), date.get('content','') if date else '', "原厂新闻")
                    nxt = soup.select_one("a.next.page-numbers") or next((a for a in soup.select("a[href]") if a.get_text(strip=True) == "Next" and "/news/page/" in a["href"]),None)
                    page = urljoin(page,nxt["href"]) if nxt else None
    for archive in PRESS_ARCHIVES:
        try:
            queue = [archive]
            visited = set()
            while queue:
                current = queue.pop()
                if current in visited:
                    continue
                visited.add(current)
                soup = BeautifulSoup(get(current), "lxml")
                for a in soup.select("a[href]"):
                    target = urldefrag(urljoin(current,a["href"]))[0]
                    parsed = urlsplit(target)
                    if parsed.hostname != urlsplit(archive).hostname or parsed.scheme != "https":
                        continue
                    if re.search(r"/(?:news|press-release[s]?)[-/]details?/", parsed.path, re.I):
                        entries.setdefault(target, ("SiTime",clean(a.get_text(" ",strip=True)),"","原厂新闻"))
                    elif parsed.path == urlsplit(archive).path and re.fullmatch(r"(?:Year|page)=\d+",parsed.query,re.I) and target not in visited:
                        queue.append(target)
        except (OSError,ValueError) as exc:
            print("News archive unavailable:",archive,str(exc),flush=True)
    return entries


def article(item):
    url, (brand, title, date, kind) = item
    key = sha256(url.encode()).hexdigest()[:20]
    cache = CACHE / (key + ".json")
    if cache.exists():
        cached = json.loads(cache.read_text())
        if cached.get("body") or cached.get("layoutChecked"):
            return cached
    try:
        soup = BeautifulSoup(get(url), "lxml")
        if not title:
            header = soup.select_one('meta[property="og:title"]')
            title = header.get("content") if header else soup.title.get_text() if soup.title else ""
            title = re.sub(r"\s+[|–-]\s+(?:SiTime|TAITIEN.*)$", "", clean(title), flags=re.I)
        if not title or re.search(r"Page Not Found|Access Denied|Just a moment", title, re.I):
            raise ValueError("no article title")
        if not date:
            for tag, attr in [('article time[datetime]', 'datetime'), ('meta[property="article:published_time"]','content'), ('meta[itemprop="datePublished"]','content')]:
                stamp = soup.select_one(tag)
                if stamp and re.match(r"\d{4}-\d{2}-\d{2}",stamp.get(attr,'')):
                    date = stamp[attr][:10]
                    break
        selector = {"Microchip":"main .cmp-text p, .main-content-container .cmp-text p",
                    "SiTime":".news-full__content p, .module-news-body p, .module-news-details_content p", "Taitien":".article-body-wrap .body-text p"}[brand]
        elements = soup.select(selector)
        if not elements and brand == "Taitien" and "/wp-content/uploads/" in url:
            elements = soup.select("main p, article p, .section-lead, .section-body p") or soup.select("body p")
        if not elements and brand == "SiTime":
            elements = soup.select("article.node--view-mode-full p, main .field--name-body p")
        if not elements and brand == "Microchip":
            elements = soup.select(".main-content-container .cmp-text li, .main-content-container .cmp-text div")
        paragraphs = list(dict.fromkeys(clean(p.get_text(" ",strip=True)) for p in elements))
        paragraphs = [p for p in paragraphs if len(p)>45 and p.lower() not in ("",) and not p.startswith(("View all","Learn about our","Explore our","This website uses"))]
        desc = soup.select_one('meta[property="og:description"], meta[name="description"]')
        summary = paragraphs[0] if paragraphs else clean(desc.get("content","")) if desc else ""
        if len(summary) > 460:
            summary = summary[:460].rsplit(" ",1)[0].rstrip(".,") + "…"
        body = []
        for paragraph in paragraphs:
            if re.match(r"^(Resources:|Note: The Microchip name|Microchip Technology Inc. is a broadline supplier|Forward[- ]Looking Statements)",paragraph,re.I):
                break
            if "@" not in paragraph:
                body.append(paragraph)
        related = []
        if brand == "SiTime":
            for a in soup.select('a[href*="/company/newsroom/"]'):
                href = urldefrag(urljoin(url,a["href"]))[0]
                if urlsplit(href).hostname == "www.sitime.com" and re.fullmatch(r"/company/newsroom/(?:blog|press-release)/[\w-]+",urlsplit(href).path):
                    related.append(href)
        row = dict(id=key,brand=brand,title=title,date=date,kind=kind,url=url,summary=summary,body=body,related=sorted(set(related)))
        cache.write_text(json.dumps({**row,"layoutChecked": True},ensure_ascii=False))
        return row
    except Exception as exc:
        print("Unavailable:",url,str(exc),flush=True)
        if title:
            return dict(id=key,brand=brand,title=title,date=date,kind=kind,url=url,summary="")
        return None


def sitime_press_feed():
    endpoint = "https://news.sitime.com/feed/PressRelease.svc/GetPressReleaseList"
    params = dict(LanguageId=1, bodyType=2, pressReleaseDateFilter=3,
                  categoryId="1cb807d2-208f-4bc3-9133-6a9ad45ac3b0", pageSize=-1,
                  pageNumber=0, tagList="", includeTags="true", year=-1,
                  excludeSelection=1)
    payload = json.loads(get(endpoint + "?" + urlencode(params)))
    rows = []
    for record in payload["GetPressReleaseListResult"]:
        url = urljoin("https://news.sitime.com/", record["LinkToDetailPage"])
        published = datetime.strptime(record["PressReleaseDate"], "%m/%d/%Y %H:%M:%S").date().isoformat()
        body = BeautifulSoup(record.get("Body") or "", "lxml")
        for element in body.select("style, script, nav, footer"):
            element.decompose()
        paragraphs = [clean(p.get_text(" ", strip=True)) for p in body.select("p")]
        paragraphs = [p for p in paragraphs if len(p) > 45 and "@" not in p]
        rows.append(dict(id=sha256(url.encode()).hexdigest()[:20], brand="SiTime",
                         title=clean(BeautifulSoup(record["Headline"], "lxml").get_text()),
                         date=published, kind="原厂新闻", url=url,
                         summary=paragraphs[0][:460] if paragraphs else "", body=paragraphs))
    return rows


def main():
    CACHE.mkdir(exist_ok=True,parents=True)
    entries=listings()
    print("Archive candidates",len(entries),flush=True)
    rows = []
    seen = set()
    with ThreadPoolExecutor(max_workers=5) as pool:
        while entries:
            seen.update(entries)
            batch = [row for row in pool.map(article, entries.items()) if row]
            entries = {}
            for row in batch:
                row.pop("layoutChecked",None)
                for url in row.pop("related", []):
                    if url not in seen:
                        entries[url] = ("SiTime","","","技术文章" if "/blog/" in url else "原厂新闻")
                if row["date"] <= CUTOFF:
                    rows.append(row)
    target=ROOT / "data/manufacturer-news.js"
    if target.exists():
        previous = json.loads(target.read_text().removeprefix("export const manufacturerNews = ").strip().removesuffix(";"))
        archive = {item["url"]:item for item in previous}
        for row in rows:
            older = archive.get(row["url"],{})
            if not row.get("body") and older.get("body"):
                row["body"] = older["body"]
            archive[row["url"]] = row
        rows = list(archive.values())
    try:
        press = sitime_press_feed()
        rows = list({row["url"]: row for row in [*rows, *press]}.values())
        print("SiTime press releases", len(press), flush=True)
    except (OSError, ValueError, KeyError) as error:
        print("Press feed unavailable", str(error), flush=True)
    rows.sort(key=lambda r:(r["date"],r["title"]),reverse=True)
    if set(r["brand"] for r in rows)!=set(ORIGINS):
        raise ValueError("one or more manufacturer archives missing")
    target.with_suffix(".tmp").write_text("export const manufacturerNews = "+json.dumps(rows,ensure_ascii=False,indent=2)+";\n")
    target.with_suffix(".tmp").replace(target)
    publish_index(rows)
    print("Published",len(rows),flush=True)


if __name__=="__main__":
    main()
