import { sections } from "./guide-content.js";
import { products } from "./catalog.js";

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
const selectedProduct = sectionKey === "products" ? products.find(p => p.model === params.get("sku")) : null;
function productUrl(model) {
  return topicUrl("products") + "&sku=" + encodeURIComponent(model);
}
const title = selectedProduct?.model || topic?.title || section.name;
document.title = title + " | Fastime 一站式时钟选型采购平台";
document.getElementById("guide-title").textContent = title;
document.getElementById("guide-intro").textContent = selectedProduct?.summary || (topic || section).intro;
const crumbs = document.getElementById("breadcrumbs");
crumbs.append(link("首页","index.html")," / ",link(section.name,topicUrl(sectionKey)));
if (selectedProduct || topic) crumbs.append(" / ", title);
const side = document.getElementById("topic-links");
side.append(link(section.name,topicUrl(sectionKey),"side-title"));
for (const entry of section.topics) {
  const item = link(entry.title,topicUrl(sectionKey,entry.id));
  if (entry === topic) item.setAttribute("aria-current","page");
  side.append(item);
}

function overview() {
  const grid = el("div","","topic-grid");
  for (const entry of section.topics) {
    const card = link("",topicUrl(sectionKey,entry.id),"topic-card");
    card.append(el("h2",entry.title),el("p",entry.intro));
    if (sectionKey === "products") {
      const count = products.filter(p => entry.types.includes(p.type)).length;
      card.append(el("small",count + " 个型号 / 系列 →"));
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
  const library = products.filter(p => p.datasheetUrl);
  maker.append(new Option("全部厂商",""), ...[...new Set(library.map(p=>p.brand))].sort().map(name => new Option(name,name)));
  controls.append(keyword,maker);
  const count = el("p","","doc-count");
  count.setAttribute("aria-live","polite");
  const rows = el("div","","doc-list");
  const more = el("button","显示更多规格书","outline");
  more.type = "button";
  let limit = 20;
  function render() {
    const hits = library.filter(p => (!maker.value || p.brand === maker.value) && p.model.toLowerCase().includes(keyword.value.trim().toLowerCase()));
    count.textContent = hits.length ? hits.length + " 个型号有原厂规格书" : "没有匹配的规格书，可尝试系列名或联系芯聚。";
    rows.replaceChildren();
    for (const p of hits.slice(0,limit)) {
      const row = el("div","","doc-row");
      const model = link(p.model,productUrl(p.model));
      const pdf = link("原厂 PDF ↗",p.datasheetUrl,"doc");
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
  more.addEventListener("click",()=>{limit += 20; render();});
  content.append(controls,count,rows,more);
  render();
}

function inquiryForm() {
  const subject = topic.title;
  const form = el("form","","inquiry-form");
  const fields = [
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
    const body = subject + "\n型号：" + data.get("model") + "\n数量：" + data.get("qty") + "\n需求：" + (data.get("details") || "待沟通");
    const message = el("pre",body);
    const address = "sales@simacity.com.cn";
    const send = link("打开邮箱发送给芯聚","mailto:" + address + "?subject=" + encodeURIComponent(subject+" · "+data.get("model")) + "&body=" + encodeURIComponent(body),"outline");
    result.replaceChildren(message,send,el("p","收件地址 " + address));
  });
  content.append(form);
}

function article() {
  if (topic.checks) {
    const box = el("section","","article-box");
    box.append(el("h2",sectionKey === "service" ? "办理要点" : "选型要点"));
    const list = el("ul");
    for (const item of topic.checks) list.append(el("li",item));
    box.append(list);content.append(box);
  }
  if (topic.types) {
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
  if (["sample","quote","replace"].includes(topic.id)) inquiryForm();
  const actions = el("div","","guide-chips");
  if (sectionKey === "technical") actions.append(link("检索原厂规格书",topicUrl("technical","pdf"),"outline"));
  if (sectionKey === "service") actions.append(link("打开采购清单","index.html#purchase-list","outline"));
  actions.append(link("联系芯聚","contact.html","outline"));
  content.append(actions);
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
  if (p.datasheetUrl) sourceLinks.unshift(["打开原厂规格书 ↗",p.datasheetUrl]);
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
}
if (selectedProduct) productPage(selectedProduct);
else if (topic) article();
else overview();
