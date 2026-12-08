"""Read official model-level document tables and request links alongside the catalog importer."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote
from urllib.request import Request, urlopen
import json
import re
from lxml import html

CACHE = Path(__file__).resolve().parents[1] / ".fastime-import/document-tables"


def model_documents(model):
    url = model["url"]
    brand = model["brand"]
    if brand == "Microchip":
        # The public device sitemap uses lower-case slugs, even for mixed-case chart links.
        url = url.rsplit("/",1)[0] + "/" + url.rsplit("/",1)[1].lower()
    saved = CACHE / (sha256(url.encode()).hexdigest() + ".json")
    if saved.exists():
        return json.loads(saved.read_text())
    documents = {}
    request = ""
    with urlopen(Request(url, headers={"User-Agent":"Fastime-Catalog/1.0"}), timeout=16) as r:
        tree = html.fromstring(r.read())
    if brand == "Microchip":
        for encoded in tree.xpath('//*[@data-regular-documents]/@data-regular-documents'):
            for d in json.loads(encoded):
                if d.get("documentCategoryTitle", "").lower() not in ("data sheets","datasheets","data sheet"):
                    continue
                target = d.get("mchp:Link") or ""
                if d.get("mchp:IsSecure") or d.get("mchp:IsEula"):
                    request = url + "#Documentation"
                    continue
                path = urlsplit(target)
                if path.scheme != "https" or path.hostname not in ("ww1.microchip.com","www.microchip.com") or not path.path.lower().endswith(".pdf"):
                    continue
                title = d.get("dc:title") or unquote(path.path.rsplit("/",1)[-1])
                documents[target] = str(title)
    elif brand == "SiTime":
        for href in tree.xpath('//a[contains(@href,"request-datasheet?product=")]/@href'):
            target = urljoin(url,href)
            if urlsplit(target).hostname == "www.sitime.com":
                request = target
                break
    else:
        for a in tree.xpath('//a[@href]'):
            if re.sub(r"\s+","",a.text_content().lower()) != "datasheet":
                continue
            target=urlsplit(urljoin(url,a.get("href")))
            if target.hostname in ("www.taitien.com","taitien.com") and target.path.lower().endswith(".pdf"):
                documents[target._replace(scheme="https").geturl()] = unquote(target.path.rsplit("/",1)[-1])
    result = {"links":documents,"request":request,"source":url}
    saved.write_text(json.dumps(result,ensure_ascii=False))
    return result


def attach_documents(records):
    CACHE.mkdir(exist_ok=True,parents=True)
    def update(row):
        try:
            result = model_documents(row)
        except (OSError,ValueError) as exc:
            print("Document table unavailable",row["model"],str(exc),flush=True)
            return
        links = result["links"]
        if row["brand"] == "Microchip" and links and result.get("source"):
            row["url"] = result["source"]
        if links:
            key = row["model"].lower()
            primary = row.get("datasheetUrl")
            if primary not in links:
                primary = next((u for u in links if key in unquote(urlsplit(u).path.rsplit("/",1)[-1]).lower()),next(iter(links)))
                if row.get("datasheetUrl") != primary:row.pop("datasheetVerified",None)
                row["datasheetUrl"] = primary
            if len(links)>1:
                row["datasheets"] = [{"url":u,"title":t} for u,t in links.items()]
        if result["request"]:
            row["datasheetRequestUrl"]=result["request"]
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(update,records))
