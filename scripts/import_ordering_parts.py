"""Read public Microchip purchasing tables and the ordering tables in Taitien PDFs."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from html import unescape
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode, quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".fastime-import"
STORE = "https://www.microchipdirect.com"
PART = re.compile(r"[A-Za-z0-9][A-Za-z0-9._+/#() -]{0,99}")
ROW = re.compile(r'<tr\b[^>]*\bclass="product-overview"[^>]*\bdata-product="([^"]+)"', re.I)


def micro_table(model, refresh):
    cache = CACHE / "merchant" / "families" / (quote(model, safe="") + ".json")
    if cache.is_file() and not refresh:
        return json.loads(cache.read_text())
    url = STORE + "/api/product/ParametricChart?" + urlencode({"deviceFamily": model})
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "Fastime-Catalog/1.0"}), timeout=45) as response:
                html = json.load(response)
            if not isinstance(html, str):
                raise ValueError("unexpected response")
            codes = sorted({unescape(code).strip() for code in ROW.findall(html)})
            if not codes and html.strip() != "No Products Found" and not re.search(r'id\s*=\s*"paramchart-table"', html):
                raise ValueError("unrecognized table")
            if any(not PART.fullmatch(code) for code in codes):
                raise ValueError("unexpected part characters")
            cache.parent.mkdir(parents=True, exist_ok=True)
            tmp = cache.with_suffix(".tmp")
            tmp.write_text(json.dumps(codes))
            tmp.replace(cache)
            return codes
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise
            time.sleep(int(error.headers.get("Retry-After") or 3))
        except (TimeoutError, OSError):
            if attempt == 2:
                raise
            time.sleep(2)


def store_codes(model, refresh):
    table = set(micro_table(model, refresh))
    path = CACHE / "merchant" / "search" / (quote(model, safe="") + ".json")
    if path.is_file() and not refresh:
        return sorted(table | set(json.loads(path.read_text())))
    query = urlencode({"searchTerm": model})
    with urlopen(STORE + "/api/product/getpartsbysearch?" + query, timeout=40) as response:
        results = json.load(response)
    if not isinstance(results, list):
        raise ValueError("unexpected store search response")
    # Search can also return alternatives. Keep literal family matches only.
    codes = {r["CPN"] for r in results if isinstance(r.get("CPN"), str)
             and r["CPN"].upper().startswith(model.upper()) and PART.fullmatch(r["CPN"])}
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(sorted(codes)))
    tmp.replace(path)
    return sorted(table | codes)


def fetch_tables(models, refresh):
    def load(model):
        try:
            return model, store_codes(model, refresh), None
        except Exception as exc:
            return model, [], str(exc)
    result, failures = {}, {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for index, (model, codes, error) in enumerate(pool.map(load, models), 1):
            result[model] = codes
            if error:
                failures[model] = error
            if index % 100 == 0:
                print(index, "families checked,", len(failures), "failed", flush=True)
    return result, failures


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    catalog = (ROOT / "data/official-products.js").read_text()
    products = json.loads(catalog.split(" = ", 1)[1].split(";\nexport", 1)[0])
    models = [p["model"] for p in products if p["brand"] == "Microchip"]
    tables, failures = fetch_tables(models, args.refresh)
    (CACHE / "merchant" / "failures.json").write_text(json.dumps(failures, indent=2))
    print("Microchip", len(tables), "checked,", sum(map(len,tables.values())), "table entries,", len(failures), "failed", flush=True)


if __name__ == "__main__":
    main()
