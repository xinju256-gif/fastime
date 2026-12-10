"""Publish confirmed store part/family associations and explicit datasheet ordering codes."""
from collections import defaultdict
from pathlib import Path
import json
import re
import subprocess
from urllib.parse import unquote, urlsplit

from import_ordering_parts import CACHE, ROOT, PART
from import_products import product_type


def document_url(value, hosts):
    if not value:
        return ""
    url = urlsplit(value)
    if url.scheme not in ("https", "http") or url.hostname not in hosts:
        return ""
    return url._replace(scheme="https").geturl()


def microchip(products):
    directory = CACHE / "merchant"
    groups = {}
    for path in sorted((directory / "families").glob("*.json")):
        for code in json.loads(path.read_text()):
            groups[code] = unquote(path.stem).upper()
    records = {}
    docs = defaultdict(dict)
    paths = sorted((directory / "timing").glob("[0-9]*.json")) + sorted((directory / "parts").glob("*.json"))
    for path in paths:
        data = json.loads(path.read_text())
        for row in data["products"] if isinstance(data, dict) else data:
            code = row.get("CPN")
            family = (row.get("DeviceFamilyName") or "").strip().upper()
            if not code or not family or not PART.fullmatch(code) or not PART.fullmatch(family):
                continue
            url = document_url(row.get("MicrochipWebSiteURL"), {"www.microchip.com", "microchip.com"})
            if family not in products and not url:
                continue
            groups[code] = family
            if url:
                records[family] = url
            for doc in row.get("DataSheets") or []:
                pdf = document_url(doc.get("datasheetURL"), {"ww1.microchip.com", "www.microchip.com", "microchip.com"})
                if pdf and urlsplit(pdf).path.lower().endswith(".pdf"):
                    docs[family][pdf] = doc.get("displayName") or unquote(urlsplit(pdf).path.split("/")[-1])
    result = defaultdict(list)
    for code, family in sorted(groups.items()):
        if family not in products:
            titles = " ".join(docs[family].values()).lower()
            kind = product_type("microchip", titles)
            if kind == "MEMS 振荡器" and "mems" not in titles:
                kind = "石英振荡器" if "crystal oscillator" in titles else "时钟器件"
            products[family] = dict(model=family, brand="Microchip", type=kind,
                url=records[family], summary=family + " 系列原厂资料及公开订购料号。", level="型号页")
        p = products[family]
        if p["brand"] != "Microchip":
            raise ValueError("ambiguous manufacturer for " + family)
        result[p["model"]].append(code)
    for family, urls in docs.items():
        if not urls:
            continue
        p = products[family]
        links = {doc["url"]: doc["title"] for doc in p.get("datasheets", [])}
        if p.get("datasheetUrl"):
            links.setdefault(p["datasheetUrl"], unquote(urlsplit(p["datasheetUrl"]).path.split("/")[-1]))
        links.update(urls)
        p.setdefault("datasheetUrl", next(iter(sorted(urls))))
        if len(links) > 1:
            p["datasheets"] = [dict(url=url, title=title) for url,title in sorted(links.items())]
    return result


def taitien(products):
    documents = {r["url"]: r["sha256"] for r in map(json.loads, (CACHE / "taitien-pdfs.jsonl").read_text().splitlines())}
    result = {}
    for p in list(products.values()):
        if p["brand"] != "Taitien":
            continue
        digest = documents[p["datasheetUrl"]]
        path = CACHE / "documents/taitien" / (digest + ".pdf")
        text = subprocess.check_output(["pdftotext", "-layout", str(path), "-"], stderr=subprocess.DEVNULL).decode()
        model = p["model"]
        for actual in ("DT-5151", "DT-6565", "NF-16M384-7000"):
            if actual in text and (actual in model or model == "NF-16.384M-7000" and actual.startswith("NF-")) and actual != model:
                del products[model.upper()]
                p.setdefault("aliases", []).append(model)
                p["model"] = model = actual
                products[actual] = p
        sections = re.split(r"(?im)^[ \t]*(?:Table\s*1[ \t]*:?[ \t]*)?Ordering Information[ \t]*$", text)
        codes = set()
        if len(sections) > 1:
            table = sections[-1]
            stem = re.fullmatch(r"(N[A-Z]-\d+M\d*-)[\dA-Z]{4}", model)
            if stem:
                codes.update(re.findall(r"\b" + re.escape(stem[1]) + r"[\dA-Z]{4}\b", table))
            elif model in ("DT-5151", "DT-6565", "DTA-450"):
                codes.update(re.findall(r"\b" + re.escape(model) + r"-[A-Z]\b", table))
            elif model == "PXW-3":
                codes.update(re.findall(r"(?m)^[ \t]*(PXW-3 Kit|1201-\d{8}|P[A-Z]-\d{3}-B)\s{2,}", table))
        if re.fullmatch(r"S-[A-Z]{5}-\d[A-Z]{2}\d{2}",model) and model in text[:250]:
            codes.add(model)
        if codes:
            result[model] = sorted(codes)
    return result


def sitime(products):
    source = CACHE / "reconciliation/sitime-other.json"
    records = json.loads(source.read_text())
    slugs = (ROOT / "data/sitime-parts/other.txt").read_text().splitlines()
    if set(slugs) != {row[0] for row in records}:
        raise ValueError("refresh the nonstandard SiTime part pages before publishing")
    result = defaultdict(list)
    for slug, name, family, url in records:
        if name.lower().replace(".", "") != slug:
            raise ValueError("SiTime URL and part number disagree: " + slug)
        if family.upper() not in products:
            products[family.upper()] = dict(model=family, brand="SiTime", type=product_type("sitime",url),
                url=url, summary=family + " 系列原厂资料及公开订购料号。", level="型号页")
        result[family].append(name)
    return result


def main():
    catalog = ROOT / "data/official-products.js"
    head, tail = catalog.read_text().split(";\nexport", 1)
    products = {p["model"].upper():p for p in json.loads(head.split(" = ",1)[1])}
    parts = {"SiTime": sitime(products), "Microchip": microchip(products), "Taitien": taitien(products)}
    output = ROOT / "data/published-parts.js"
    if output.exists():
        previous = json.loads(output.read_text().split(" = ", 1)[1].rsplit(";", 1)[0])
        for brand, families in previous.items():
            for family, codes in families.items():
                if family.upper() in products:
                    assigned = {code for values in parts[brand].values() for code in values}
                    retained = set(codes) - assigned
                    parts[brand][family] = sorted(set(parts[brand].get(family, [])) | retained)
    content = "export const publishedParts = " + json.dumps(parts, ensure_ascii=False, sort_keys=True, indent=1) + ";\n"
    tmp = output.with_suffix(".tmp")
    tmp.write_text(content)
    tmp.replace(output)
    tmp = catalog.with_suffix(".tmp")
    tmp.write_text("export const officialProducts = " + json.dumps(list(products.values()), ensure_ascii=False, indent=2) + ";\nexport" + tail)
    tmp.replace(catalog)
    for brand, data in parts.items():
        print(brand, len(data), "families with explicit codes,", len(set().union(*map(set,data.values()))), "unique codes")


if __name__ == "__main__":
    main()
