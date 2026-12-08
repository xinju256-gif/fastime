"""Merge official parametric tables and current product pages into the published catalog."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlsplit, unquote, quote
from urllib.request import Request, urlopen
from xml.etree import ElementTree
import json
import re
from bs4 import BeautifulSoup

from product_documents import attach_documents
from import_products import ROOT, WORK, product_type, read_product

MICRO = "https://www.microchip.com"
SI = "https://www.sitime.com"
TAI = "https://www.taitien.com"
CACHE = WORK / "catalog-refresh"


def fetch(url):
    req = Request(url, headers={"User-Agent":"Fastime-Catalog/1.0"})
    with urlopen(req,timeout=16) as r:
        return r.read()


def table_ids(node):
    if node["branchId"].startswith("chartno_"):
        yield int(node["branchId"].split("_")[1])
    for child in node["subCategories"]:
        yield from table_ids(child)


def table_type(number, text):
    mapped = {953:"时钟缓冲器",917:"时钟发生器",270:"时钟发生器",261:"时钟发生器",302:"时钟发生器",
              1063:"抖动衰减器",1051:"石英晶体",1392:"OCXO",1054:"TCXO",1053:"VCXO",
              1574:"石英振荡器",508:"实时时钟",155:"实时时钟",851:"实时时钟",922:"实时时钟"}
    if number in mapped:
        return mapped[number]
    if "oscillator" in text.lower() and "mems" not in text.lower() and not re.search(r'\b[OTV]CXO\b',text,re.I):
        return "石英振荡器" if "crystal" in text.lower() else "时钟器件"
    return product_type("microchip",text)


def micro_tables():
    roots=json.loads(fetch(MICRO+"/chartAPIPreviewExternal/api/Chart/GetAllParametricDropdownView"))
    ids={1051}
    for root in roots:
        if root["name"] in ("Clock and Timing","Real-Time Clock"):
            ids.update(table_ids(root))
    models={}
    def load(i):
        return i,json.loads(fetch(MICRO+"/ChartAPIPreviewExternal/api/Chart/GetChartParametricSearchViewById?chartId="+str(i)))
    with ThreadPoolExecutor(max_workers=4) as pool:
        for i,table in pool.map(load,sorted(ids)):
            for item in table["chartData"]:
                name=item["demographics"]["Product"].strip()
                url=urljoin(MICRO,item.get("productPageLink") or "")
                if "/en-us/product/" not in url or not re.fullmatch(r'[a-zA-Z0-9_.+ /()-]+',name):continue
                desc=BeautifulSoup(item.get("description") or item.get("productDescriptiveName") or table["chartDemographics"]["name"],"lxml").get_text(" ",strip=True)
                key=name.upper()
                row=models.setdefault(key,dict(model=name,brand="Microchip",url=url,summary=desc,type="时钟器件",level="型号页"))
                typ=table_type(i,desc)
                if typ!="时钟器件":row["type"]=typ
                pdf=item.get("pdfDatasheetLink")
                if pdf and pdf.lower().endswith(".pdf"):row["pdfCandidate"]=quote(urljoin(MICRO,pdf),safe=":/@%+_-().")
    return models


def micro_page(row):
    soup=BeautifulSoup(fetch(row["url"]),"lxml")
    crumb=soup.select_one(".cmp-breadcrumb__list")
    path=crumb.get_text(" ",strip=True) if crumb else ""
    h=soup.select_one(".dcf-descriptive-name")
    desc=h.get_text(" ",strip=True) if h else ""
    docs=[]
    for a in soup.select("a[href]"):
        url=urljoin(row["url"],a["href"])
        if urlsplit(url).hostname in ("www.microchip.com","ww1.microchip.com") and urlsplit(url).path.lower().endswith(".pdf") and (a.find_parent(class_="Datasheetcontent") or re.search(r"data\s*sheet",a.get_text(" ",strip=True),re.I)):
            docs.append(url)
    return dict(path=path,desc=desc,pdf=next(iter(docs),""))


def indexed_documents():
    result = {}
    for filename in sorted((WORK/"probe").glob("microchip-documents-*")):
        for loc in ElementTree.parse(filename).findall("./{*}url/{*}loc"):
            url = loc.text.strip()
            path = unquote(urlsplit(url).path).lower()
            if (urlsplit(url).hostname != "ww1.microchip.com" or not path.endswith(".pdf") or
                not ("/datasheets/" in path or ("/devicedoc/" in path and re.search(r'data[-_ ]?sheet',path)))):
                continue
            basename = path.rsplit("/",1)[-1][:-4]
            tokens = re.findall(r"[a-z0-9]+",basename)
            for start in range(min(3,len(tokens))):
                if not re.match(r"[a-z]{1,7}\d",tokens[start]):
                    continue
                for length in (1,2,3):
                    key = "-".join(tokens[start:start+length]).upper()
                    result.setdefault(key, url)
    return result


def refresh_micro(catalog):
    documents=indexed_documents()
    tables=micro_tables()
    print("Microchip parametric models",len(tables),flush=True)
    # A descriptive H1 on a legacy product page may have been imported as its model.
    chart_models_by_url = {r["url"].lower():key for key,r in tables.items()}
    for key,old in list(catalog.items()):
        canonical = chart_models_by_url.get(old["url"].lower())
        if old["brand"] == "Microchip" and canonical and canonical != key:
            catalog.pop(key)
    for key,row in tables.items():
        old=catalog.get(key,{})
        catalog[key]={**old,**row}
        if row["type"]=="时钟器件" and old.get("type"):catalog[key]["type"]=old["type"]
    candidates=[r for r in catalog.values() if r["brand"]=="Microchip"]
    def update(row):
        key=row["model"].upper()
        cache=CACHE/(re.sub(r'[^a-zA-Z0-9_.-]','_',key)+".json")
        try:
            info=json.loads(cache.read_text()) if cache.exists() else {}
            if not info or (not info.get("pdf") and not row.get("datasheetUrl") and not info.get("checkedHero")):
                info=micro_page(row)
                info["checkedHero"]=True
                cache.write_text(json.dumps(info,ensure_ascii=False))
        except Exception as exc:
            print("Product page unavailable",key,str(exc),flush=True)
            info={}
        path=info.get("path","")
        if key not in tables and path and not re.search(r'clock|timing|oscillator|crystal|frequency|synchroniz',path,re.I):
            return key,None
        if re.search(r"rectifier|schottky|diode",row["model"],re.I):return key,None
        if info.get("pdf"):row["datasheetUrl"]=info["pdf"]
        if not row.get("datasheetUrl") and key in documents:row["datasheetUrl"]=documents[key]
        candidate=row.pop("pdfCandidate",None)
        if candidate and not row.get("datasheetUrl"):
            # Only use a lookup endpoint when it resolves to a PDF or a manufacturer PDF URL.
            try:
                with urlopen(Request(candidate,method="HEAD"),timeout=10) as res:
                    if res.headers.get_content_type()=="application/pdf" or (urlsplit(res.url).hostname=="ww1.microchip.com" and res.url.lower().endswith(".pdf")):
                        row["datasheetUrl"]=res.url
            except OSError:pass
        if info.get("desc"):row["summary"]=info["desc"]
        if key not in tables and path:
            parsed=table_type(0,row["summary"]+" "+path)
            if parsed!="时钟器件":row["type"]=parsed
        return key,row
    with ThreadPoolExecutor(max_workers=6) as pool:
        for key,row in pool.map(update,candidates):
            if row:catalog[key]=row
            else:catalog.pop(key)


def sitime_families():
    soup=BeautifulSoup(fetch(SI+"/products"),"lxml")
    hubs={a['href'] for a in soup.select('a[href^="/products/"]') if a['href'].count('/')<=3}
    def children(path):
        try:
            page=BeautifulSoup(fetch(SI+path),"lxml")
            return {urljoin(SI,a["href"]) for a in page.select('a[href]') if re.search(r'/products/.*/sit[a-z]*\d+[a-z]?/?$',a["href"],re.I)}
        except OSError:return set()
    with ThreadPoolExecutor(max_workers=4) as pool:
        return set().union(*pool.map(children,sorted(hubs)))


def refresh_others(catalog):
    si=sitime_families()
    for url in sorted(si):
        model=url.rstrip("/").rsplit("/",1)[-1]
        key=model.upper()
        if key not in catalog:
            catalog[key]=dict(model="SiT"+model[3:].upper(),brand="SiTime",url=url,type=product_type("sitime",url),
                              summary="SiTime "+model.upper(),level="型号页")
        elif "/parts/" in catalog[key]["url"]:catalog[key]["url"]=url
    tai=ElementTree.fromstring(fetch(TAI+"/ti-products-sitemap.xml"))
    known_urls={row["url"].rstrip('/') for row in catalog.values()}
    candidates=[n.text for n in tai.findall("./{*}url/{*}loc") if n.text.rstrip('/') not in known_urls and '/ti-products/' in n.text.rstrip('/')]
    for url in candidates:
        try:
            key=url.rstrip('/').rsplit('/',1)[-1]
            record,docs=read_product("taitien",key,url,fetch(url).decode())
            if docs:record["datasheetUrl"]=docs[0]
            if record["model"].upper() in catalog:record["model"]=key.upper()
            catalog[record["model"].upper()]=record
        except (OSError,ValueError) as exc:print("Taitien unavailable",url,exc)
    # Find public, model-specific legacy PDF documents linked on official SiTime pages.
    def doc(row):
        model=row["model"]
        candidates=[row["url"],SI+"/support/resource-library/datasheets/"+model.lower()+"-datasheet"]
        for url in candidates:
            try:
                soup=BeautifulSoup(fetch(url),"lxml")
                for a in soup.select("a[href]"):
                    target=urljoin(url,a["href"])
                    path=unquote(urlsplit(target).path).lower()
                    if urlsplit(target).hostname=="www.sitime.com" and path.endswith(".pdf") and model.lower() in path and 'datasheet' in re.sub(r'[-_ ]','',path):
                        with urlopen(target,timeout=12) as response:
                            if response.read(5)==b"%PDF-":return row["model"].upper(),target
            except OSError:continue
        return row["model"].upper(),None
    with ThreadPoolExecutor(max_workers=4) as pool:
        for key,url in pool.map(doc,[r for r in catalog.values() if r["brand"]=="SiTime" and not r.get("datasheetUrl")]):
            if url:catalog[key].update(datasheetUrl=url,datasheetVerified=True)


def main():
    CACHE.mkdir(exist_ok=True,parents=True)
    target=ROOT/"data/official-products.js"
    data,tail=target.read_text().removeprefix("export const officialProducts = ").split(";\nexport const indexedPartCount")
    catalog={p["model"].upper():p for p in json.loads(data)}
    refresh_micro(catalog)
    refresh_others(catalog)
    attach_documents(catalog.values())
    text="export const officialProducts = "+json.dumps(list(catalog.values()),ensure_ascii=False,indent=2)+";\nexport const indexedPartCount"+tail
    target.with_suffix(".tmp").write_text(text)
    target.with_suffix(".tmp").replace(target)
    print("Published products",len(catalog),flush=True)


if __name__=="__main__":
    main()
