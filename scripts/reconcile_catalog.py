"""Reconcile published timing series against current official indexes without discarding history."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

from expand_catalog import fetch, micro_tables
from import_products import ROOT, WORK, product_type, read_product

AUDIT = WORK / "reconciliation"
SI = "https://www.sitime.com"


def sitemap(url):
    raw = fetch(url)
    tree = ET.fromstring(raw)
    if tree.tag.rsplit("}", 1)[-1] not in ("sitemapindex", "urlset"):
        raise ValueError("invalid official sitemap")
    return tree


def main():
    AUDIT.mkdir(exist_ok=True, parents=True)
    path = ROOT / "data/official-products.js"
    before, tail = path.read_text().split(";\nexport const indexedPartCount")
    rows = json.loads(before.split(" = ", 1)[1])
    catalog = {p["model"].upper(): p for p in rows}
    report = {"checkedAt": datetime.now(timezone.utc).isoformat(), "newModels": [], "sources": []}
    # Re-read every current SiTime ordering sitemap. Do not infer unlisted configurations.
    root = sitemap(SI + "/en/sitemap.xml")
    urls = [n.text.strip() for n in root.findall("./{*}sitemap/{*}loc")]
    if not urls or any(not u.startswith(SI + "/") for u in urls):
        raise ValueError("unexpected SiTime sitemap list")
    def load(url):
        tree = sitemap(url)
        return [n.text.strip() for n in tree.findall("./{*}url/{*}loc")]
    parts = defaultdict(set)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for links in pool.map(load, urls):
            for url in links:
                if not url.startswith(SI + "/parts/"):
                    continue
                slug = url.rsplit("/", 1)[-1].lower()
                if not re.fullmatch(r"[a-z0-9-]+", slug):
                    continue
                match = re.match(r"sit[a-z]*\d+", slug)
                parts[match.group() if match else "other"].add(slug)
    if not parts or sum(map(len, parts.values())) < 1000:
        raise ValueError("incomplete ordering index response")
    output = ROOT / "data/sitime-parts"
    output.mkdir(exist_ok=True)
    # Preserve previously published ordering records, including mature models.
    for file in output.glob("*.txt"):
        parts[file.stem].update(file.read_text().splitlines())
    for family, codes in parts.items():
        tmp = output / (family + ".tmp")
        tmp.write_text("\n".join(sorted(codes)) + "\n")
        tmp.replace(output / (family + ".txt"))
    family_urls = {}
    for node in sitemap(SI + "/en_sitemap.xml").findall("./{*}url/{*}loc"):
        url = node.text.strip()
        slug = url.rstrip("/").rsplit("/", 1)[-1].lower()
        if "/products/" in url and re.fullmatch(r"sit[a-z]*\d+[a-z]?", slug):
            family_urls[slug] = url
    for family in sorted(set(parts) | set(family_urls)):
        if family == "other":
            continue
        key = next((p["model"].upper() for p in catalog.values() if any(alias.lower() == family for alias in p.get("aliases", []))),family.upper())
        url = family_urls.get(family) or SI + "/parts/" + next(iter(sorted(parts[family])))
        if key not in catalog:
            model = "SiT" + family[3:].upper()
            catalog[key] = dict(model=model, brand="SiTime", type=product_type("sitime", url),
                                url=url, summary=model + " 原厂公开系列与订购料号。", level="型号页")
            report["newModels"].append(["SiTime", model, url])
        if family in parts:
            catalog[key]["orderableCount"] = len(parts[family])
    report["sources"].append({"brand":"SiTime", "url":SI + "/en/sitemap.xml",
                               "sitemaps":len(urls), "orderingCodes":sum(map(len, parts.values()))})
    current_micro = micro_tables()
    for key, item in current_micro.items():
        item.pop("pdfCandidate", None)
        if key not in catalog:
            catalog[key] = item
            report["newModels"].append(["Microchip",item["model"],item["url"]])
    report["sources"].append({"brand":"Microchip",
        "url":"https://www.microchip.com/chartAPIPreviewExternal/api/Chart/GetAllParametricDropdownView",
        "series":len(current_micro), "orderingCodesStatus":"see Microchip Direct purchasing tables and merchant sitemaps"})
    tai_url = "https://www.taitien.com/ti-products-sitemap.xml"
    tai = [n.text.strip() for n in sitemap(tai_url).findall("./{*}url/{*}loc")
           if "/ti-products/" in n.text.strip().rstrip("/")]
    known = {p["url"].lower().rstrip("/") for p in catalog.values() if p["brand"] == "Taitien"}
    for url in tai:
        if url.lower().rstrip("/") in known:
            continue
        key = url.rstrip("/").rsplit("/",1)[-1]
        record, documents = read_product("taitien", key, url, fetch(url).decode())
        if record["model"].upper() in catalog:
            record["model"] = key.upper()
        if documents:
            record["datasheetUrl"] = documents[0]
        catalog[record["model"].upper()] = record
        report["newModels"].append(["Taitien",record["model"],url])
    report["sources"].append({"brand":"Taitien","url":tai_url,"series":len(tai),
                              "orderingCodesStatus":"see explicit ordering tables in manufacturer datasheets"})
    count = sum(map(len,parts.values()))
    tmp = path.with_suffix(".tmp")
    tmp.write_text("export const officialProducts = " + json.dumps(list(catalog.values()),ensure_ascii=False,indent=2)
                   + ";\nexport const indexedPartCount = " + str(count) + ";\n")
    tmp.replace(path)
    (AUDIT/"coverage.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print(json.dumps(report,ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
