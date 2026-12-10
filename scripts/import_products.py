"""Import verified official product records from saved manufacturer sitemap files."""

import argparse
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

from crawl_catalog import BRANDS, Crawler, Page


ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / ".fastime-import"
NAME = {"sitime": "SiTime", "microchip": "Microchip", "taitien": "Taitien"}
SI_FAMILY = re.compile(r"sit[a-z]*\d+[a-z]?", re.I)
MICROCHIP_TIMING = re.compile(r"(?:ds[abcg]|vx[mnpzl]|vmk|zl|sy|pl)\d", re.I)
SITEMAPS = {
    "sitime": {
        "sitime-legacy-map": "https://www.sitime.com/en_sitemap.xml",
        "sitime-paginated-index": "https://www.sitime.com/en/sitemap.xml",
    },
    "microchip": {
        "microchip-silicon": "https://www.microchip.com/silicon-devices-sitemap.xml",
        "microchip-silicon-new": "https://www.microchip.com/silicon-devices-sitemap-new.xml",
        "microchip-documents-1": "https://www.microchip.com/documents_1.xml",
        "microchip-documents-2": "https://www.microchip.com/documents_2.xml",
    },
    "taitien": {"taitien-ti-map": "https://www.taitien.com/ti-products-sitemap.xml"},
}


def urls(path):
    root = ElementTree.parse(path)
    return [node.text.strip() for node in root.findall("./{*}url/{*}loc") if node.text]


def fetch_sitemap(crawler, url, path):
    _, _, content = crawler.fetch(url, binary=True, byte_limit=16 * 1024 * 1024)
    root = ElementTree.fromstring(content)
    if root.tag.rsplit("}", 1)[-1] not in {"sitemapindex", "urlset"}:
        raise ValueError("expected an XML sitemap")
    path.write_bytes(content)
    return root


def refresh_indexes(brand, crawler, source):
    source.mkdir(parents=True, exist_ok=True)
    for name, url in SITEMAPS[brand].items():
        root = fetch_sitemap(crawler, url, source / name)
        if name == "sitime-paginated-index":
            for number, child in enumerate(root.findall("./{*}sitemap/{*}loc"), 1):
                fetch_sitemap(crawler, child.text.strip(), source / f"sitime-map-{number}")


def index_urls(brand, source):
    if brand == "sitime":
        indexed = urls(source / "sitime-legacy-map")
        aliases = {}
        for url in indexed:
            slug = url.rsplit("/", 1)[-1].lower()
            if "/products/" in url and SI_FAMILY.fullmatch(slug):
                aliases[slug] = url
        for sitemap in sorted(source.glob("sitime-map-*")):
            for url in urls(sitemap):
                slug = url.rsplit("/", 1)[-1]
                family = re.match(r"sit[a-z]*\d+", slug, re.I)
                if "/parts/" in url and family:
                    aliases.setdefault(family.group().lower(), url)
        return list(aliases.items())
    if brand == "microchip":
        indexed = sorted(set(urls(source / "microchip-silicon") + urls(source / "microchip-silicon-new")))
        return [(url.rsplit("/", 1)[-1], url) for url in indexed
                if "/en-us/product/" in url and MICROCHIP_TIMING.match(url.rsplit("/", 1)[-1])]
    return [(url.rsplit("/", 1)[-1], url) for url in urls(source / "taitien-ti-map") if "/ti-products/" in url]


def product_type(brand, description):
    value = description.lower()
    for keywords, label in (
        (("ocxo", "oven controlled"), "OCXO"),
        (("tcxo", "temperature compensated"), "TCXO"),
        (("vcxo", "voltage controlled oscillator", "voltage-controlled-oscillators"), "VCXO"),
        (("resonator",), "谐振器"),
        (("qcm",), "石英晶体"),
        (("quartz crystal", "crystal unit", "tuning fork", "tuning-fork", "precision crystal"), "石英晶体"),
        (("clock buffer", "clock fanout", "clock-buffers", "fanout buffer"), "时钟缓冲器"),
        (("jitter cleaner", "jitter-attenuation", "network-synchroniz", "jitter attenuat"), "抖动衰减器"),
        (("clock generator", "clock-generators"), "时钟发生器"),
        (("real-time clock", "real time clock"), "实时时钟"),
        (("oscillat", "clock oscillator"), "MEMS 振荡器" if brand != "taitien" else "石英振荡器"),
    ):
        if any(keyword in value for keyword in keywords):
            return label
    return "时钟器件"


def label(text):
    return " ".join(unescape(re.sub(r"<[^>]+>", "", text)).split())


def read_product(brand, key, url, html):
    page = Page()
    page.feed(html)
    title = label("".join(page.title))
    model = key.upper()
    if brand == "sitime":
        model = "SiT" + key[3:].upper()
        cs_model = re.match(r"^(CS\d+)\s*\|", title)
        if cs_model:
            model = cs_model[1]
    if brand == "microchip":
        heading = re.search(r'<h1\b[^>]*class="[^"]*\bdcf-product-title\b[^"]*"[^>]*>(.*?)</h1>', html, re.S)
        if not heading:
            raise ValueError("official product heading missing")
        model = label(heading.group(1))
        description = re.search(r'<meta\b[^>]*name="description"[^>]*content="([^"]*)"', html)
        if description:
            title = label(description.group(1))
    if brand == "taitien":
        heading = re.search(r'<h1\b[^>]*>(.*?)</h1>', html, re.S)
        title = label(heading.group(1)) if heading else title.split(" - TAITIEN")[0]
        tail = re.split(r"\s[\-–—]\s", title)[-1].strip()
        tail = re.sub(r"\s+Type$", "", tail, flags=re.I)
        if re.fullmatch(r"[A-Z0-9_]+(?:[ /.-][A-Z0-9_]+)*", tail) and len(tail) <= 32:
            model = tail
        else:
            model = key.upper()
    if not re.fullmatch(r"[A-Za-z0-9_./+() -]{1,100}", model):
        raise ValueError("unrecognized product model")
    docs = []
    for link in page.links:
        target = urljoin(url, link)
        path = urlsplit(target).path.lower()
        if brand == "sitime" and "/datasheet/" in path:
            docs.append(target)
        if brand == "microchip" and "/datasheets/" in path and path.endswith(".pdf"):
            docs.append(target)
    if brand == "taitien":
        for target in re.findall(r'<a\b[^>]*href="([^"]+)"[^>]*>\s*Datasheet\s*</a>', html, re.I):
            parsed = urlsplit(urljoin(url, unescape(target)))
            if parsed.path.lower().endswith(".pdf"):
                docs.append(parsed._replace(scheme="https").geturl())
    if brand == "sitime":
        docs.insert(0, "https://www.sitime.com/datasheet/" + model)
    if brand == "sitime" and "/parts/" in url:
        url = next((urljoin(url, x) for x in page.links
                    if x.startswith("/products/") and x.rsplit("/", 1)[-1].lower() == key), url)
    record_type = product_type(brand, title + " " + url)
    if brand == "microchip" and record_type == "时钟器件":
        if key.startswith(("dsa", "dsc", "dsb", "dsg")):
            record_type = "MEMS 振荡器"
        if key.startswith(("vxm", "vxn", "vmk", "vxp", "vxz", "vxl")):
            record_type = "石英晶体"
    result = {"model": model, "brand": NAME[brand], "type": record_type,
              "url": url, "summary": title or NAME[brand] + " " + model, "level": "型号页"}
    return result, list(dict.fromkeys(docs))


def save_jsonl(path, data):
    with path.open("a", encoding="utf-8") as target:
        target.write(json.dumps(data, ensure_ascii=False) + "\n")


def store_pdf(crawler, url, folder, manifest, requested=None):
    resolved, _, content = crawler.fetch(url, binary=True)
    if not content.lstrip().startswith(b"%PDF-"):
        raise ValueError("document bytes do not identify a PDF")
    checksum = sha256(content).hexdigest()
    (folder / (checksum + ".pdf")).write_bytes(content)
    save_jsonl(manifest, {"requested": requested or url, "url": resolved, "sha256": checksum})


def legacy_sitime_pdfs(crawler, source_errors, done, folder, documents, errors):
    links = dict.fromkeys(json.loads(line)["url"] for line in source_errors.read_text().splitlines())
    for primary in links:
        if primary in done:
            continue
        model = primary.rsplit("/", 1)[-1].lower()
        resource = "https://www.sitime.com/support/resource-library/datasheets/" + model + "-datasheet"
        try:
            resolved, content_type, content = crawler.fetch(resource)
            if content_type != "text/html":
                raise ValueError("legacy resource did not return HTML")
            page = Page()
            page.feed(content)
            candidates = [urljoin(resolved, link) for link in page.links
                          if model in urlsplit(link).path.lower() and urlsplit(link).path.lower().endswith(".pdf")]
            if not candidates:
                raise ValueError("no model PDF linked from the official legacy resource")
            store_pdf(crawler, candidates[0], folder, documents, requested=primary)
        except (OSError, ValueError, LookupError) as error:
            save_jsonl(errors, {"url": resource, "primary": primary, "error": str(error)})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("brand", choices=BRANDS)
    parser.add_argument("--source", type=Path, default=WORK / "probe")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--delay", type=float, default=1)
    parser.add_argument("--phase", choices=("index", "pages", "pdfs", "legacy"), default="pages")
    args = parser.parse_args()
    if not 0.35 <= args.delay <= 3600:
        parser.error("--delay must be between 0.35 and 3600 seconds")
    if args.phase == "legacy" and args.brand != "sitime":
        parser.error("the legacy resource lookup is available for SiTime")
    hosts, _ = BRANDS[args.brand]
    crawler = Crawler(hosts, args.delay)
    WORK.mkdir(exist_ok=True)
    if args.phase == "index":
        refresh_indexes(args.brand, crawler, args.source)
        return
    products = WORK / (args.brand + "-products.jsonl")
    documents = WORK / (args.brand + "-pdfs.jsonl")
    errors = WORK / (args.brand + "-" + args.phase + "-errors.jsonl")
    if args.phase == "pages":
        done = {json.loads(line)["key"] for line in products.read_text().splitlines()} if products.exists() else set()
        entries = index_urls(args.brand, args.source)
        for key, url in entries[args.offset:None if args.limit is None else args.offset + args.limit]:
            if key in done:
                continue
            try:
                resolved, content_type, content = crawler.fetch(url)
                if content_type != "text/html":
                    raise ValueError("product did not return HTML")
                record, docs = read_product(args.brand, key, resolved, content)
                save_jsonl(products, {"key": key, "record": record, "pdfs": docs})
            except (OSError, ValueError, LookupError) as error:
                save_jsonl(errors, {"key": key, "url": url, "error": str(error)})
    else:
        downloaded = {json.loads(line)["requested"] for line in documents.read_text().splitlines()} if documents.exists() else set()
        folder = WORK / "documents" / args.brand
        folder.mkdir(parents=True, exist_ok=True)
        if args.phase == "legacy":
            source_errors = WORK / "sitime-pdfs-errors.jsonl"
            if source_errors.exists():
                legacy_sitime_pdfs(crawler, source_errors, downloaded, folder, documents, errors)
            return
        product_rows = [json.loads(line) for line in products.read_text().splitlines()]
        links = list(dict.fromkeys(url for row in product_rows for url in row["pdfs"]))
        for url in links[args.offset:None if args.limit is None else args.offset + args.limit]:
            if url in downloaded:
                continue
            try:
                store_pdf(crawler, url, folder, documents)
            except (OSError, ValueError, LookupError) as error:
                save_jsonl(errors, {"url": url, "error": str(error)})


if __name__ == "__main__":
    main()
