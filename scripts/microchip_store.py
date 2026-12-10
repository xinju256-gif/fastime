"""Read Microchip Direct's public Clock and Timing search pages, retaining catalog fields."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from time import sleep
from threading import Event
from urllib.error import HTTPError
from urllib.parse import quote, unquote, urlencode
from xml.etree import ElementTree
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".fastime-import/merchant/timing"
PAGE_SIZE = 15
FIELDS = ("CPN", "DeviceFamilyName", "MicrochipWebSiteURL", "DataSheets", "ProductDescription", "TaxonomyGroup")


def page(start, refresh):
    path = CACHE / f"{start}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text())
    query = urlencode([("CPN", "Timing"), ("facet", "on"), ("facet", "true"),
                       ("fq", 'Category1:("Clock and Timing")'), ("facet.field", "Category1"),
                       ("start", start), ("rows", PAGE_SIZE)])
    for attempt in range(3):
        try:
            with urlopen("https://www.microchipdirect.com/api/Product/ProductInfo?" + query, timeout=30) as response:
                data = json.load(response)
            if data["startIndex"] != start or data["rows"] != PAGE_SIZE:
                raise ValueError("unexpected pagination")
            page_data = {"total": data["totalResults"], "products": [
                {key: p.get(key) for key in FIELDS} for p in data["products"]
            ]}
            tmp = path.with_suffix(".tmp")
            tmp.write_text(json.dumps(page_data))
            tmp.replace(path)
            return page_data
        except HTTPError as error:
            if error.code == 403 or attempt == 2:
                raise
            sleep(2 ** attempt)
        except (OSError, ValueError, KeyError):
            if attempt == 2:
                raise
            sleep(2 ** attempt)


def collect(refresh=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    total = page(0, refresh)["total"]
    if not 0 < total < 1000000:
        raise ValueError("unexpected catalog size")
    blocked = Event()
    def fetch(start):
        if (CACHE / f"{start}.json").exists() and not refresh:
            return None
        if blocked.is_set():
            return [start, "deferred after manufacturer access denial"]
        try:
            page(start, refresh)
            return None
        except Exception as exc:
            if isinstance(exc, HTTPError) and exc.code == 403:
                blocked.set()
            return [start, str(exc)]
    failures = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for index, failure in enumerate(pool.map(fetch, range(PAGE_SIZE, total, PAGE_SIZE)), 1):
            if failure:
                failures.append(failure)
            if index % 150 == 0:
                print(index, "pages checked", len(failures), "failed", flush=True)
    (CACHE / "errors.json").write_text(json.dumps(failures))
    print(total, "search results,", len(failures), "unread pages")


def lookup_parts(models):
    """Resolve remaining merchant URLs and search hits to an explicit device family."""
    merchant = CACHE.parent
    verified = {r["CPN"] for path in CACHE.glob("[0-9]*.json")
                for r in json.loads(path.read_text())["products"]}
    for path in (merchant / "families").glob("*.json"):
        verified.update(json.loads(path.read_text()))
    candidates = {code for path in (merchant / "search").glob("*.json")
                  for code in json.loads(path.read_text())}
    prefixes = tuple(model.upper() for model in models if len(model) >= 4) + ("DSA", "DSC")
    for path in merchant.glob("[0-9]*.xml"):
        for node in ElementTree.parse(path).findall("./{*}url/{*}loc"):
            url = node.text or ""
            if url.startswith("https://www.microchipdirect.com/product/"):
                code = unquote(url.split("/product/", 1)[1])
                if code.upper().startswith(prefixes):
                    candidates.add(code)
    directory = merchant / "parts"
    directory.mkdir(exist_ok=True)
    blocked = Event()
    def lookup(code):
        path = directory / (quote(code, safe="") + ".json")
        if path.exists():
            return None
        if blocked.is_set():
            return [code, "deferred after manufacturer access denial"]
        query = urlencode({"CPN": code, "exact": "true"})
        for attempt in range(3):
            try:
                with urlopen("https://www.microchipdirect.com/api/Product/ProductInfo?" + query, timeout=35) as response:
                    data = json.load(response)
                groups = data if isinstance(data, list) else [data] if isinstance(data, dict) else []
                rows = [p for group in groups for p in group.get("products", [])
                        if (p.get("CPN") or "").upper() == code.upper() and p.get("DeviceFamilyName")]
                records = [{k: p.get(k) for k in FIELDS} for p in rows]
                tmp = path.with_suffix(".tmp")
                tmp.write_text(json.dumps(records))
                tmp.replace(path)
                return None
            except (OSError, ValueError) as exc:
                if isinstance(exc, HTTPError) and exc.code == 403:
                    blocked.set()
                    return [code, str(exc)]
                if attempt == 2:
                    return [code, str(exc)]
                sleep(2 ** attempt)
    targets = sorted(candidates - verified)
    failures = []
    print(len(targets), "additional ordering codes to verify", flush=True)
    with ThreadPoolExecutor(max_workers=5) as pool:
        for i, failure in enumerate(pool.map(lookup, targets), 1):
            if failure:
                failures.append(failure)
            if i % 500 == 0:
                print(i, "codes checked,", len(failures), "failures", flush=True)
    (merchant / "part-errors.json").write_text(json.dumps(failures))


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--resolve-parts", action="store_true")
    args = parser.parse_args()
    if args.resolve_parts:
        text = (ROOT / "data/official-products.js").read_text()
        products = json.loads(text.split(" = ", 1)[1].split(";\nexport", 1)[0])
        lookup_parts([p["model"] for p in products if p["brand"] == "Microchip"])
    else:
        collect(args.refresh)
