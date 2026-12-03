"""Build storefront data and the PDF manifest from the official import cache."""

import csv
import json
from collections import defaultdict
import re
from urllib.parse import unquote, urlsplit

from import_products import NAME, ROOT, WORK, index_urls, product_type, urls
from crawl_catalog import BRANDS


def records(path):
    if not path.exists():
        return []
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    return [json.loads(line) for line in lines if line.endswith("\n")]


def microchip_document_index(source):
    """Cross-reference official device and document sitemaps by explicit model identifier."""
    documents = defaultdict(list)
    candidates = {url.rsplit("/", 1)[-1].lower(): url for name in ("microchip-silicon", "microchip-silicon-new")
                  for url in urls(source / name) if "/en-us/product/" in url}
    normalized = {re.sub(r"[-_]", "", model): model for model in candidates}
    for path in sorted(source.glob("microchip-documents-*")):
        for link in urls(path):
            origin = urlsplit(link)
            if origin.hostname != "ww1.microchip.com" or not origin.path.lower().endswith(".pdf"):
                continue
            if not re.search(r"/(?:TCG|TIM)/ProductDocuments/DataSheets/", origin.path, re.I):
                continue
            filename = unquote(origin.path.rsplit("/", 1)[-1])
            tokens = re.split(r"[-_\s]+", filename.removesuffix(".pdf").lower())
            for prefix in (tokens[0], "".join(tokens[:2]), "".join(tokens[:3])):
                key = normalized.get(prefix)
                if key and len(key) >= 4:
                    documents[key].append(link)
                    break
    return {key: (candidates[key], list(dict.fromkeys(links))) for key, links in documents.items()}


def main():
    source = WORK / "probe"
    destination = ROOT / "data"
    parts_directory = destination / "sitime-parts"
    parts_directory.mkdir(parents=True, exist_ok=True)
    parts = defaultdict(set)
    for path in sorted(source.glob("sitime-map-*")):
        for url in urls(path):
            if not url.startswith("https://www.sitime.com/parts/"):
                continue
            slug = url.rsplit("/", 1)[-1].lower()
            family = re.match(r"(sit[a-z]*\d+)[a-z0-9-]*$", slug)
            if family:
                parts[family.group(1)].add(slug)
            elif re.fullmatch(r"[a-z0-9-]+", slug):
                parts["other"].add(slug)
    for family, slugs in sorted(parts.items()):
        (parts_directory / (family + ".txt")).write_text("\n".join(sorted(slugs)) + "\n")

    catalog = []
    manifest = []
    seen = set()
    for brand in NAME:
        official = {row["key"]: row for row in records(WORK / (brand + "-products.jsonl"))}
        verified = {row["requested"]: row for row in records(WORK / (brand + "-pdfs.jsonl"))}
        indexed = dict(index_urls(brand, source))
        if brand == "microchip":
            for key, (url, docs) in microchip_document_index(source).items():
                indexed.setdefault(key, url)
                if key not in official:
                    description = unquote(urlsplit(docs[0]).path.rsplit("/", 1)[-1]).removesuffix(".pdf").replace("-", " ")
                    product = {"model": key.upper(), "brand": NAME[brand], "type": product_type(brand, description),
                               "url": url, "summary": description, "level": "型号页"}
                    official[key] = {"record": product, "pdfs": docs}
                elif not official[key]["pdfs"]:
                    official[key]["pdfs"] = docs
        for key, url in indexed.items():
            row = official.get(key)
            if row:
                product = row["record"].copy()
                product["type"] = product_type(brand, product["summary"] + " " + url) if product["type"] == "时钟器件" else product["type"]
                if brand == "microchip" and product["type"] == "时钟器件" and key.startswith(("dsa", "dsb", "dsc", "dsg")):
                    product["type"] = "MEMS 振荡器"
            elif brand == "sitime" and key in parts:
                product = {"model": "SiT" + key[3:].upper(), "brand": NAME[brand],
                           "type": product_type(brand, url), "url": url,
                           "summary": "SiTime 原厂料号索引系列。", "level": "型号页"}
            else:
                continue
            origin = urlsplit(product["url"])
            if origin.scheme != "https" or origin.hostname not in BRANDS[brand][0]:
                continue
            if brand == "sitime" and key in parts:
                product["orderableCount"] = len(parts[key])
            if product["model"].upper() in seen:
                if brand != "taitien":
                    continue
                # Some Taitien titles reuse a series label for multiple public product pages.
                product["model"] = key.upper()
                if product["model"] in seen:
                    continue
            seen.add(product["model"].upper())
            sources = [verified[link] for link in (row or {}).get("pdfs", []) if link in verified]
            if sources:
                product["datasheetUrl"] = sources[0]["url"]
                product["datasheetVerified"] = True
            for link in (row or {}).get("pdfs", []):
                document = verified.get(link)
                parsed = urlsplit(link)
                public_pdf = (parsed.scheme == "https" and parsed.hostname in BRANDS[brand][0]
                              and parsed.path.lower().endswith(".pdf"))
                if document:
                    manifest.append([product["brand"], product["model"], product["url"], document["url"],
                                     document["sha256"], brand + "/" + document["sha256"] + ".pdf"])
                elif public_pdf:
                    manifest.append([product["brand"], product["model"], product["url"], link, "", ""])
                    product.setdefault("datasheetUrl", link)
            catalog.append(product)

    (destination / "official-products.js").write_text(
        "export const officialProducts = " + json.dumps(catalog, ensure_ascii=False, indent=2)
        + ";\nexport const indexedPartCount = " + str(sum(map(len, parts.values()))) + ";\n",
        encoding="utf-8",
    )
    archive = WORK / "documents"
    archive.mkdir(exist_ok=True)
    with (archive / "index.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["品牌", "型号", "原厂型号页", "原厂规格书", "SHA-256", "归档文件"])
        writer.writerows(manifest)
    for name in NAME.values():
        entries = [item for item in catalog if item["brand"] == name]
        print(name, len(entries), "product series/pages;", sum("datasheetUrl" in p for p in entries),
              "with official PDF links;", sum(bool(p.get("datasheetVerified")) for p in entries), "with downloaded PDFs")
    print(sum(map(len, parts.values())), "unique indexed SiTime ordering codes")


if __name__ == "__main__":
    main()
