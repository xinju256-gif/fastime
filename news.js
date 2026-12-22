const manufacturerNews = JSON.parse(document.getElementById("news-index").textContent);

const view = document.getElementById("news-view");
const query = new URLSearchParams(location.search);
const pageSize = 20;
function node(tag,text,cls) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function anchor(text,url,cls) {
  const a = node("a",text,cls);
  a.href = url;
  return a;
}
function newsUrl(params) {
  const search = params.toString();
  return "news.html" + (search ? "?" + search : "");
}
async function articlePage(item) {
  const back = new URLSearchParams(query);
  back.delete("id");
  const article = node("article",null,"article-box news-article");
  const meta = [item.brand,item.kind,item.date].filter(Boolean).join(" · ");
  article.append(node("p",meta,"news-meta"),node("h1",item.title));
  const body = node("div");
  const status = node("p", "正在加载正文…", "news-meta");
  status.setAttribute("role", "status");
  article.append(body, status);
  async function loadBody() {
    status.textContent = "正在加载正文…";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch("data/news/" + item.id.slice(0, 1) + ".json", {signal: controller.signal});
      if (!response.ok) throw new Error(response.statusText);
      const paragraphs = (await response.json())[item.id];
      if (!Array.isArray(paragraphs)) throw new Error("Missing article");
      body.replaceChildren(...paragraphs.map(text => node("p", text)));
      status.remove();
    } catch {
      status.textContent = "正文加载失败，可阅读原厂原文或";
      const retry = node("button", "重新加载", "outline");
      retry.onclick = loadBody;
      status.append(retry);
      body.textContent = item.summary;
    } finally {
      clearTimeout(timer);
    }
  }
  const source = anchor("阅读原厂原文 ↗",item.url,"outline");
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  const actions = node("div",null,"guide-chips");
  actions.append(source,anchor("返回新闻列表",newsUrl(back),"outline"));
  article.append(actions);
  view.replaceChildren(article);
  await loadBody();
  document.title = item.title + " | FASTIME 新闻中心";
}
function newsArchive() {
  const header = node("header");
  header.append(node("h1","新闻中心"),node("p","查看原厂发布的产品动态、公司新闻与技术文章。","news-meta"));
  const filters = node("form",null,"doc-controls");
  const search = node("input");
  search.type = "search";
  search.placeholder = "搜索标题、型号或关键词";
  search.setAttribute("aria-label",search.placeholder);
  search.value = query.get("q") || "";
  const controls = {};
  function select(key,label,options) {
    const field = node("select");
    field.setAttribute("aria-label",label);
    field.append(new Option(label,""),...options.map(v => new Option(v,v)));
    field.value = options.includes(query.get(key)) ? query.get(key) : "";
    controls[key] = field;
    return field;
  }
  filters.append(search,select("brand","全部厂商",["SiTime","Microchip","Taitien"]),
    select("kind","全部内容",["原厂新闻","技术文章"]),
    select("year","全部年份",[...new Set(manufacturerNews.map(i=>i.date.slice(0,4)).filter(Boolean))].sort().reverse()));
  const status = node("p","","doc-count");
  status.setAttribute("aria-live","polite");
  const list = node("div",null,"news-list");
  const pager = node("nav",null,"guide-chips");
  pager.setAttribute("aria-label","新闻翻页");
  const tabs = node("nav", null, "guide-chips");
  tabs.setAttribute("aria-label", "内容分类");
  for (const kind of ["原厂新闻", "技术文章"]) {
    tabs.append(anchor(kind, newsUrl(new URLSearchParams({kind})), "outline"));
  }
  function render(reset = false) {
    const params = new URLSearchParams();
    const term = search.value.trim();
    if (term) params.set("q",term);
    for (const [k,f] of Object.entries(controls)) if (f.value) params.set(k,f.value);
    const matches = manufacturerNews.filter(item =>
      (!controls.brand.value || item.brand === controls.brand.value) &&
      (!controls.kind.value || item.kind === controls.kind.value) &&
      (!controls.year.value || item.date.startsWith(controls.year.value)) &&
      (!term || [item.title,item.summary,item.brand].join(" ").toLowerCase().includes(term.toLowerCase())));
    const pages = Math.max(1,Math.ceil(matches.length/pageSize));
    const requested = Number(query.get("page"));
    const page = !reset && Number.isInteger(requested) ? Math.max(1,Math.min(pages,requested)) : 1;
    if (page > 1) params.set("page",String(page));
    if (reset) {
      query.delete("page");
      history.replaceState(null,"",newsUrl(params));
    }
    status.textContent = matches.length ? "共 " + matches.length + " 篇 · 第 " + page + " / " + pages + " 页" : "没有匹配的文章，可调整关键词或筛选条件。";
    list.replaceChildren();
    for (const item of matches.slice((page-1)*pageSize,page*pageSize)) {
      const article = node("article");
      const target = new URLSearchParams(params);
      target.set("id",item.id);
      article.append(node("small",[item.brand,item.kind,item.date].filter(Boolean).join(" · "),"news-meta"));
      const h = node("h2");
      h.append(anchor(item.title,newsUrl(target)));
      article.append(h);
      if (item.summary) article.append(node("p",item.summary,"news-excerpt"));
      list.append(article);
    }
    pager.replaceChildren();
    for (const [title,n] of [["上一页",page-1],["下一页",page+1]]) {
      if (n<1 || n>pages) continue;
      const target = new URLSearchParams(params);
      target.set("page",String(n));
      pager.append(anchor(title,newsUrl(target),"outline"));
    }
  }
  search.addEventListener("input",()=>render(true));
  filters.addEventListener("change",()=>render(true));
  filters.addEventListener("submit",e=>{e.preventDefault();render(true);});
  render();
  view.replaceChildren(header,tabs,filters,status,list,pager);
}
const selectedNews = manufacturerNews.find(item=>item.id===query.get("id"));
if (selectedNews) articlePage(selectedNews);
else newsArchive();
