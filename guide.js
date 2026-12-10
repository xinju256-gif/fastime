import { sections } from "./guide-content.js";
import { products, orderingSource, matchesCatalogTerm } from "./catalog.js";
import { loadOrderingCodes } from "./ordering.js";

const params = new URLSearchParams(location.search);
const sectionKey = Object.hasOwn(sections, params.get("section")) ? params.get("section") : "products";
const section = sections[sectionKey];
const topic = section.topics.find(item => item.id === params.get("topic"));
const content = document.getElementById("topic-content");
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(text, href, className) {
  const node = el("a", text, className);
  node.href = href;
  return node;
}
function topicUrl(key, id) {
  if (id === "news" && ["technical","service"].includes(key)) return "news.html";
  const query = new URLSearchParams({section:key});
  if (id) query.set("topic",id);
  return "guide.html?" + query;
}
function catalogUrl(types = [], model = "") {
  const query = new URLSearchParams();
  for (const type of types) query.append("type",type);
  if (model) query.set("q",model);
  return "index.html?" + query + "#catalog";
}
const selectedProduct = sectionKey === "products" ? products.find(p => p.model === params.get("sku") || p.aliases?.includes(params.get("sku"))) : null;
function productUrl(model) {
  return topicUrl("products") + "&sku=" + encodeURIComponent(model);
}
const isDirectory = params.get("view") === "directory";
const title = isDirectory ? "全站栏目索引" : selectedProduct?.model || topic?.title || section.name;
document.title = title + " | Fastime 一站式时钟选型采购平台";
document.getElementById("guide-title").textContent = title;
document.getElementById("guide-intro").textContent = isDirectory ? "按栏目名称、应用或型号系列查找页面。" : selectedProduct?.summary || (topic || section).intro;
const crumbs = document.getElementById("breadcrumbs");
crumbs.append(link("首页","index.html")," / ",link(section.name,topicUrl(sectionKey)));
const parent = section.topics.find(item => item.id === topic?.parent);
if (parent) crumbs.append(" / ", link(parent.title,topicUrl(sectionKey,parent.id)));
if (selectedProduct || topic) crumbs.append(" / ", title);
const side = document.getElementById("topic-links");
side.append(link(section.name,topicUrl(sectionKey),"side-title"));
const roots = section.topics.filter(item => !item.parent);
const children = topic ? section.topics.filter(item => item.parent === topic.id) : [];
const siblings = parent ? section.topics.filter(item => item.parent === parent.id) : roots;
for (const entry of siblings) {
  const item = link(entry.title,topicUrl(sectionKey,entry.id));
  if (entry === topic) item.setAttribute("aria-current","page");
  side.append(item);
}

const seriesByName = new Map(products.flatMap(p => [p.model,...(p.aliases || [])].map(name => [name.toUpperCase(),p])));
// Specialist categories can span multiple manufacturers and base device types.
const categoryTerms = {
  differential: /differential.{0,35}oscillator|oscillator.{0,35}differential|differential-oscillators/i,
  "automotive-xo": /automotive.{0,45}oscillat|oscillat.{0,45}automotive|auto-aec-q100-timing/i,
  digital: /digitally.controlled.oscillator|digital.controlled.oscillator/i,
  spread: /spread.spectrum.{0,35}oscillat|spread-spectrum-oscillators/i,
  "low-frequency": /32.khz|32[.,]768\s*khz|low.frequency.oscillat/i,
  "wide-temp": /ruggedized-timing|high.temp.{0,35}oscillat/i,
  mhz: /\/mhz-oscillators\/lvcmos|general.purpose.{0,20}(?:mhz|cmos).{0,20}oscillat/i,
  sync: /network.synchroniz|jitter.cleaner|jitter.attenuat|synchronous.ethernet/i
};
function categoryProducts(entry) {
  const childModels = section.topics.filter(t => t.parent === entry.id).flatMap(t => t.models || []);
  const models = new Set([...(entry.models || []), ...childModels]);
  const keywords = categoryTerms[entry.id];
  return products.filter(p => entry.types?.includes(p.type) || models.has(p.model.toUpperCase()) || p.aliases?.some(name => models.has(name.toUpperCase())) ||
    keywords?.test(p.summary + " " + p.url));
}

function categoryList(entry) {
  const items = entry.brand
    ? products.filter(p => p.brand === entry.brand).sort((a,b) => a.model.localeCompare(b.model,"en",{numeric:true}))
    : categoryProducts(entry);
  const box = el("section","","article-box");
  box.append(el("h2",entry.brand ? entry.brand + " 完整型号目录" : "本分类型号与系列"));
  const controls = el("div","","doc-controls");
  const search = el("input");
  search.type = "search";
  search.placeholder = entry.brand ? "搜索 " + entry.brand + " 型号或系列" : "搜索本分类型号";
  search.setAttribute("aria-label",search.placeholder);
  const maker = el("select");
  const filterKey = entry.brand ? "type" : "brand";
  maker.setAttribute("aria-label",entry.brand ? "筛选器件类型" : "筛选本分类厂商");
  maker.append(new Option(entry.brand ? "全部器件类型" : "全部厂商",""),
    ...[...new Set(items.map(p => p[filterKey]))].sort().map(value => new Option(value,value)));
  controls.append(search,maker);
  const status = el("p","","doc-count");
  status.setAttribute("aria-live","polite");
  const rows = el("div","","doc-list");
  const more = el("button","显示更多型号","outline");
  more.type = "button";
  let limit = 25;
  function render() {
    const term = search.value.trim().toLowerCase();
    const found = items.filter(p => (!maker.value || maker.value === p[filterKey]) && matchesCatalogTerm(p,term));
    status.textContent = "共 " + found.length + " 个型号 / 系列，已显示 " + Math.min(found.length,limit) + " 个";
    if (!found.length) status.textContent = "没有匹配的型号，请调整关键词或器件类型。";
    rows.replaceChildren();
    for (const p of found.slice(0,limit)) {
      const row = el("div","","doc-row");
      row.append(link(p.model,productUrl(p.model)),el("span",p.brand+" · "+p.type));
      row.append(link(p.datasheetUrl ? "原厂规格书 ↗" : p.datasheetRequestUrl ? "向原厂申请 ↗" : "原厂资料 ↗",p.datasheetUrl || p.datasheetRequestUrl || p.url,"doc"));
      if (p.orderableCount) row.append(link("订购料号（" + p.orderableCount.toLocaleString("zh-CN") + "）",productUrl(p.model) + "#ordering-codes","doc"));
      rows.append(row);
    }
    more.hidden = found.length <= limit;
  }
  function reset() { limit = 25; render(); }
  search.addEventListener("input",reset);
  maker.addEventListener("change",reset);
  more.addEventListener("click",()=>{ limit += 25; render(); });
  box.append(controls,status,rows,more);
  for (const model of (entry.models || []).filter(name => !seriesByName.has(name.toUpperCase()))) {
    box.append(link(model + " · 联系芯聚核对",topicUrl("service","quote") + "&model=" + encodeURIComponent(model),"outline"));
  }
  content.append(box);
  render();
}

function overview(entries = roots) {
  const grid = el("div","","topic-grid");
  for (const entry of entries) {
    const card = link("",topicUrl(sectionKey,entry.id),"topic-card");
    card.append(el("h2",entry.title),el("p",entry.intro));
    if (sectionKey === "products") {
      card.append(el("small",categoryProducts(entry).length + " 个型号 / 系列 →"));
    } else if (entry.brand) {
      card.append(el("small",products.filter(p => p.brand === entry.brand).length + " 个型号 / 系列 →"));
    } else card.append(el("small","查看详情 →"));
    grid.append(card);
  }
  content.append(grid);
}

function datasheets() {
  const controls = el("div","","doc-controls");
  const keyword = el("input");
  keyword.type = "search";
  keyword.placeholder = "输入型号，如 DSC1001";
  keyword.setAttribute("aria-label","规格书型号");
  const maker = el("select");
  maker.setAttribute("aria-label","规格书厂商");
  const state = el("select");
  state.setAttribute("aria-label","规格书收录状态");
  state.append(new Option("已收录规格书","ready"),new Option("待补规格书","missing"));
  maker.append(new Option("全部厂商",""), ...[...new Set(products.map(p=>p.brand))].sort().map(name => new Option(name,name)));
  controls.append(keyword,maker,state);
  const count = el("p","","doc-count");
  count.setAttribute("aria-live","polite");
  const rows = el("div","","doc-list");
  const more = el("button","显示更多规格书","outline");
  more.type = "button";
  let limit = 20;
  function render() {
    const missing = state.value === "missing";
    const hits = products.filter(p => Boolean(p.datasheetUrl) !== missing && (!maker.value || p.brand === maker.value) && matchesCatalogTerm(p,keyword.value.trim().toLowerCase()));
    count.textContent = hits.length ? hits.length + (missing ? " 个型号待补规格书，可打开原厂型号页核对" : " 个型号有原厂规格书") : "没有匹配的规格书，可尝试系列名或联系芯聚。";
    rows.replaceChildren();
    for (const p of hits.slice(0,limit)) {
      const row = el("div","","doc-row");
      const model = link(p.model,productUrl(p.model));
      const pdf = missing
        ? link(p.datasheetRequestUrl ? "向原厂申请 ↗" : "原厂型号页 ↗",p.datasheetRequestUrl || p.url,"doc")
        : link("原厂 PDF ↗",p.datasheetUrl,"doc");
      pdf.target = "_blank";
      pdf.rel = "noopener noreferrer";
      row.append(model,el("span",p.brand + " · " + p.type),pdf);
      rows.append(row);
    }
    more.hidden = hits.length <= limit;
  }
  function reset() { limit = 20; render(); }
  keyword.addEventListener("input",reset);
  maker.addEventListener("change",reset);
  state.addEventListener("change",reset);
  more.addEventListener("click",()=>{limit += 20; render();});
  content.append(controls,count,rows,more);
  render();
}

function inquiryForm() {
  const subject = topic.title;
  const form = el("form","","inquiry-form");
  const fields = topic.id === "programming" ? [
    ["model","目标系列或封装（待选可填「待选」）","text"], ["qty","烧录数量","number"],
    ["frequency","目标输出频率及单位","text"], ["details","供电、输出格式、温区及验证要求","textarea"]
  ] : [
    ["model","完整料号或系列","text"], ["qty","需求数量","number"], ["details","应用、频率或交期要求","textarea"]
  ];
  for (const [name,caption,type] of fields) {
    const label = el("label",caption);
    const input = el(type === "textarea" ? type : "input");
    if (type !== "textarea") input.type = type;
    input.name = name;
    input.required = name !== "details";
    if (name === "qty") { input.min = "1"; input.step = "1"; }
    if (name === "model") input.value = params.get("model") || "";
    label.append(input); form.append(label);
  }
  const action = el("button","生成咨询邮件","primary");
  const result = el("div","","mail-draft");
  result.setAttribute("aria-live","polite");
  form.append(action,result);
  form.addEventListener("input",()=>result.replaceChildren());
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const data = new FormData(form);
    const body = [subject, ...fields.map(([name,caption]) => caption + "：" + (data.get(name) || "待沟通"))].join("\n");
    const message = el("pre",body);
    const address = "sales@simacity.com.cn";
    const send = link("打开邮箱发送给芯聚","mailto:" + address + "?subject=" + encodeURIComponent(subject+" · "+data.get("model")) + "&body=" + encodeURIComponent(body),"outline");
    result.replaceChildren(message,send,el("p","收件地址 " + address));
  });
  content.append(form);
}

function article() {
  if (children.length) overview(children);
  if (topic.brand) return categoryList(topic);
  if (sectionKey === "products") categoryList(topic);
  if (topic.actions) {
    const actions = el("div","","guide-chips");
    for (const [label,url] of topic.actions) actions.append(link(label,url,"outline"));
    content.append(actions);
  }
  if (topic.checks) {
    const box = el("section","","article-box");
    box.append(el("h2",sectionKey === "service" ? "办理要点" : "选型要点"));
    const list = el("ul");
    for (const item of topic.checks) list.append(el("li",item));
    box.append(list);content.append(box);
  }
  if (topic.types && sectionKey !== "products") {
    const set = products.filter(p=>topic.types.includes(p.type));
    const box = el("section","","article-box");
    box.append(el("h2","相关器件"));
    const chips = el("div","","guide-chips");
    for (const type of topic.types) chips.append(link(type,catalogUrl([type]),"outline"));
    box.append(chips);
    for (const p of set.slice(0,4)) {
      const row = el("div","","doc-row");
      row.append(link(p.model,productUrl(p.model)),el("span",p.brand+" · "+p.type));
      box.append(row);
    }
    box.append(link("查看全部 "+set.length+" 个相关型号",catalogUrl(topic.types),"primary"));
    content.append(box);
  }
  if (topic.id === "pdf") return datasheets();
  if (["sample","quote","replace","programming"].includes(topic.id)) inquiryForm();
  const actions = el("div","","guide-chips");
  if (sectionKey === "technical") actions.append(link("检索原厂规格书",topicUrl("technical","pdf"),"outline"));
  if (sectionKey === "service") actions.append(link("打开采购清单","index.html#purchase-list","outline"));
  if (!topic.actions?.some(([,url]) => url === "contact.html")) actions.append(link("联系芯聚","contact.html","outline"));
  content.append(actions);
}
function orderingCatalog(p) {
  const box = el("section","","article-box");
  box.id = "ordering-codes";
  box.append(el("h2",p.model + " 订购料号"));
  const controls = el("div","","doc-controls");
  const input = el("input");
  input.type = "search";
  input.placeholder = "输入完整料号或后缀";
  input.setAttribute("aria-label","搜索订购料号");
  const count = el("p","正在读取原厂公开料号…","doc-count");
  count.setAttribute("aria-live","polite");
  const list = el("div","","doc-list");
  const pager = el("div","","guide-chips");
  const previous = el("button","上一页","outline");
  const next = el("button","下一页","outline");
  previous.type = next.type = "button";
  const pageNumber = el("span");
  const retry = el("button","重新加载料号","outline");
  retry.type = "button";
  retry.hidden = true;
  let codes = [];
  let page = 1;
  let ready = false;
  const pageSize = 50;
  function render() {
    if (!ready) return;
    const query = input.value.trim().toLowerCase();
    const term = p.brand === "SiTime" ? query.replaceAll(".","") : query;
    const normalize = code => (p.brand === "SiTime" ? code.replaceAll(".","") : code).toLowerCase();
    const exact = codes.filter(code => normalize(code) === term);
    const hits = exact.length ? exact : codes.filter(code => normalize(code).includes(term));
    const pages = Math.max(1,Math.ceil(hits.length/pageSize));
    page = Math.min(page,pages);
    count.textContent = hits.length ? hits.length.toLocaleString("zh-CN") + " 条订购料号" : "没有匹配的订购料号，请调整关键词。";
    list.replaceChildren();
    for (const code of hits.slice((page-1)*pageSize,page*pageSize)) {
      const row = el("div","","doc-row");
      const a = link(p.brand === "SiTime" ? code.toUpperCase() : code,orderingSource(p,code));
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      row.append(a,link("选型与采购",catalogUrl([],code),"doc"));
      list.append(row);
    }
    previous.disabled = page <= 1;
    next.disabled = page >= pages;
    pageNumber.textContent = page + " / " + pages;
  }
  async function load() {
    retry.hidden = true;
    previous.disabled = next.disabled = true;
    try {
      const listed = p.codes || [];
      const indexed = p.orderableCount > listed.length ? await loadOrderingCodes(p.model.toLowerCase()) : [];
      codes = [...indexed, ...listed];
      ready = true;
      render();
    } catch {
      count.textContent = "料号目录暂时无法读取，请重新加载。";
      retry.hidden = false;
    }
  }
  input.addEventListener("input",()=>{page = 1; render();});
  previous.addEventListener("click",()=>{page--; render();});
  next.addEventListener("click",()=>{page++; render();});
  retry.addEventListener("click",load);
  controls.append(input);
  pager.append(previous,pageNumber,next);
  box.append(controls,count,list,pager,retry);
  content.append(box);
  load();
}

function productPage(p) {
  const overview = el("section","","article-box");
  overview.append(el("h2","器件信息"));
  const list = el("dl","","item-specs");
  const specs = [["厂商",p.brand],["器件类型",p.type],["型号 / 系列",p.model]];
  if (p.low != null && p.high != null) specs.push(["频率",p.low === p.high ? p.low + " MHz" : p.low + "–" + p.high + " MHz"]);
  if (p.orderableCount) specs.push(["原厂订购索引",p.orderableCount.toLocaleString("zh-CN") + " 条"]);
  for (const [key,value] of specs) list.append(el("dt",key),el("dd",value));
  overview.append(list);
  const resources = el("section","","article-box");
  resources.append(el("h2","原厂资料"));
  const sources = el("div","","guide-chips");
  const sourceLinks = [["原厂产品资料 ↗",p.url]];
  if (p.datasheets?.length) {
    for (const document of p.datasheets) sourceLinks.push([document.title + " ↗",document.url]);
  } else if (p.datasheetUrl) sourceLinks.unshift(["打开原厂规格书 ↗",p.datasheetUrl]);
  if (p.datasheetRequestUrl) sourceLinks.push(["向原厂申请规格书 ↗",p.datasheetRequestUrl]);
  for (const [label,url] of sourceLinks) {
    const a = link(label,url,"outline"); a.target = "_blank"; a.rel = "noopener noreferrer"; sources.append(a);
  }
  if (!p.datasheetUrl) resources.append(el("p","可通过原厂产品资料或芯聚销售核对规格书版本。"));
  resources.append(sources);
  const buying = el("section","","article-box");
  buying.append(el("h2","采购与验证"),el("p","请按实际订购后缀确认频率、封装、电压和温度等级。价格、库存及交期由销售核实。"));
  const actions = el("div","","guide-chips");
  actions.append(link("加入清单与选型",catalogUrl([],p.model),"primary"),
    link("申请样品",topicUrl("service","sample")+"&model="+encodeURIComponent(p.model),"outline"),
    link("批量询价",topicUrl("service","quote")+"&model="+encodeURIComponent(p.model),"outline"));
  if (p.orderableCount) actions.append(link("浏览订购后缀",catalogUrl([],p.model+"*"),"outline"));
  buying.append(actions);
  content.append(overview,resources,buying);
  if (p.orderableCount) orderingCatalog(p);
}
function directory() {
  crumbs.replaceChildren(link("首页","index.html"), " / ", title);
  const input = el("input");
  input.type = "search";
  input.placeholder = "例如：光模块、SiT8008、烧录、交付";
  input.setAttribute("aria-label","检索栏目");
  const controls = el("div","","doc-controls");
  controls.append(input);
  const result = el("div","","directory");
  const total = el("p","","doc-count");
  total.setAttribute("aria-live","polite");
  content.append(controls,total,result);
  side.replaceChildren();
  function renderDirectory() {
    const term = input.value.trim().toLowerCase();
    result.replaceChildren();
    side.replaceChildren(link("全站栏目索引","guide.html?view=directory","side-title"));
    let count = 0;
    for (const [key,category] of Object.entries(sections)) {
      const group = el("section","","article-box");
      group.id = "directory-" + key;
      group.append(el("h2",category.name));
      let visible = false;
      for (const entry of category.topics.filter(row => !row.parent)) {
        const children = category.topics.filter(row => row.parent === entry.id);
        const matches = row => [category.name,row.title,row.intro,...(row.models || [])].join(" ").toLowerCase().includes(term);
        const parentMatches = matches(entry);
        const hits = parentMatches ? children : children.filter(matches);
        if (!parentMatches && !hits.length) continue;
        visible = true;
        group.append(link(entry.title,topicUrl(key,entry.id),"directory-group"));
        const links = el("div","","directory-links");
        for (const row of hits) links.append(link(row.title,topicUrl(key,row.id)));
        if (hits.length) group.append(links);
        count += hits.length + (parentMatches ? 1 : 0);
      }
      if (visible) {
        side.append(link(category.name,"#"+group.id));
        result.append(group);
      }
    }
    total.textContent = count ? "共 " + count + " 个匹配栏目" : "没有匹配栏目，可换用器件类别、接口或应用名称。";
  }
  input.addEventListener("input",renderDirectory);
  renderDirectory();
}

if (topic?.id === "news" && ["technical","service"].includes(sectionKey)) location.replace("news.html");
else if (isDirectory) directory();
else if (selectedProduct) productPage(selectedProduct);
else if (topic) article();
else overview();
