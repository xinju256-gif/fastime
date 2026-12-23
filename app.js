import { products, partFamilies, orderingSource } from "./catalog.js";
import { loadOrderingCodes } from "./ordering.js";

import { icon } from "./site.js";

const get = id => document.getElementById(id);
const byModel = new Map(products.flatMap(product => [product.model,...(product.aliases || [])].map(name => [name,product])));
const byFamily = new Map(products.filter(product => product.orderableCount).map(product => [product.model.toLowerCase(), product]));
const pageSize = 5;
const cartStorageKey = "fastime-procurement-v1";
const maxQuantity = 999999;
let page = 1;
let toastTimeout;
let orderableResults = [];
let orderableStatus = "";
let searchVersion = 0;

function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, char => entities[char]);
}

function publishedPart(code, family) {
  return {
    model: code, brand: family.brand, type: family.type, orderable: true,
    url: orderingSource(family,code), datasheetUrl: family.datasheetUrl,
    datasheetRequestUrl: family.datasheetRequestUrl, level: "型号页",
    summary: family.model + " 系列 · 原厂订购料号"
  };
}

function orderingCode(slug) {
  if (!/^[a-z0-9-]{6,100}$/.test(slug)) return null;
  const family = byFamily.get(slug.match(/^sit[a-z]*\d+/)?.[0]);
  if (!family && !/^(?:cs\d|endr|sct\d)/.test(slug)) return null;
  return {
    model: slug.toUpperCase(),
    brand: "SiTime",
    type: family?.type ?? "时钟器件",
    url: "https://www.sitime.com/parts/" + slug,
    summary: family ? family.model + " 系列 · 原厂订购料号索引" : "SiTime 原厂订购料号索引",
    level: "型号页",
    datasheetUrl: family?.datasheetUrl,
    orderable: true,
  };
}

function productByModel(model) {
  if (byModel.has(model)) return byModel.get(model);
  const part = partFamilies.get(model.toUpperCase());
  return part ? publishedPart(part.code,part.family) : orderingCode(model.toLowerCase());
}

async function searchOrderable() {
  const version = ++searchVersion;
  orderableResults = [];
  orderableStatus = "";
  const raw = get("catalog-query").value.trim().toUpperCase();
  const family = byFamily.get(raw.slice(0,-1).toLowerCase());
  const matches = [];
  if (raw.endsWith("*") && family?.codes) {
    for (const code of family.codes) matches.push(publishedPart(code,family));
  } else if (raw.length >= 3 && !byFamily.has(raw.toLowerCase())) {
    for (const [key, part] of partFamilies) {
      if (key.startsWith(raw)) matches.push(publishedPart(part.code,part.family));
    }
  }
  const exactMatches = matches.filter(part => part.model.toUpperCase() === raw);
  orderableResults = (exactMatches.length ? exactMatches : matches).filter(part => !byModel.has(part.model));
  const query = raw.toLowerCase().replaceAll(".", "");
  const input = query.replace(/\*$/, "");
  const series = (query.endsWith("*") ? input.match(/^(sit[a-z]*\d+)$/) : input.match(/^(sit[a-z]*\d+)[a-z0-9-]+$/))?.[1];
  const indexedSeries = byFamily.get(series);
  const index = indexedSeries && indexedSeries.orderableCount > (indexedSeries.codes?.length || 0) ? series : /^(?:cs\d|endr|sct\d)[a-z0-9-]*$/.test(input) ? "other" : null;
  if (!index) return;

  orderableStatus = "正在查找原厂订购料号…";
  renderCatalog();
  try {
    const codes = await loadOrderingCodes(index);
    if (version !== searchVersion) return;
    const matches = codes.includes(input) ? [input] : codes.filter(slug => slug.startsWith(input));
    const known = new Set(orderableResults.map(p => p.model.toLowerCase().replaceAll(".","")));
    orderableResults.push(...matches.filter(slug => !known.has(slug)).map(orderingCode).filter(Boolean));
    orderableStatus = "";
  } catch {
    if (version !== searchVersion) return;
    orderableStatus = "原厂料号索引暂时无法读取，请稍后重试。";
  }
  renderCatalog();
}

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(cartStorageKey));
    return new Map(Object.entries(saved ?? {}).filter(([model, quantity]) =>
      productByModel(model) && Number.isInteger(quantity) && quantity > 0 && quantity <= maxQuantity));
  } catch {
    return new Map();
  }
}

const cart = readCart();

function frequency(product) {
  if (product.orderable) return "见原厂型号页";
  if (product.low == null) return "待核对";
  if (product.low === product.high) {
    return product.low < 1 ? (product.low * 1000) + " kHz" : product.low + " MHz";
  }
  return product.low + "–" + product.high + " MHz";
}

function datasheetLink(product) {
  const target = product.datasheetUrl ?? product.datasheetRequestUrl ?? product.url;
  const label = product.datasheetUrl ? "原厂规格书" : product.datasheetRequestUrl ? "向原厂申请" : product.level === "型号页" ? "原厂资料" : product.level;
  return `<a class="doc" href="${escapeHtml(target)}" target="_blank" rel="noopener noreferrer">${icon("document")} ${escapeHtml(label)} ↗</a>`;
}

function matchesFrequency(product, band) {
  if (!band) return true;
  if (product.low == null) return false;
  if (band === "low") return product.low < 1;
  if (band === "high") return product.high > 50;
  return product.low <= 50 && product.high >= 1;
}

function mountFilters(id, key) {
  const options = new Map();
  for (const product of products) {
    options.set(product[key], (options.get(product[key]) ?? 0) + 1);
  }
  get(id).innerHTML = [...options].map(([value, count]) =>
    '<label class="filter-option"><input type="checkbox" value="' + value + '">' + value + '<small>' + count + "</small></label>"
  ).join("");
  get(id).addEventListener("change", refreshCatalog);
}

function selectedFilters(id) {
  return new Set([...get(id).querySelectorAll("input:checked")].map(input => input.value));
}

function renderCatalog() {
  const search = get("catalog-query").value.trim().toLowerCase().replace(/\*$/, "").split(/\s+/).filter(Boolean);
  const types = selectedFilters("category-filters");
  const brands = selectedFilters("brand-filters");
  const filtered = [...products, ...orderableResults].filter(product => {
    const haystack = [product.model, ...(product.aliases || []), product.brand, product.type, frequency(product), product.summary].join(" ").toLowerCase();
    const matchesSearch = search.every(word => product.orderable && product.brand === "SiTime" ? haystack.replaceAll(".", "").includes(word.replaceAll(".", "")) : haystack.includes(word));
    return matchesSearch &&
      (!types.size || types.has(product.type)) &&
      (!brands.size || brands.has(product.brand)) &&
      matchesFrequency(product, get("band").value) &&
      (!get("only-datasheets").checked || product.datasheetUrl);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, pages);
  get("result-count").innerHTML = orderableStatus ? escapeHtml(orderableStatus) : '共 <strong>' + filtered.length + "</strong> 个型号";
  get("product-rows").innerHTML = filtered.slice((page - 1) * pageSize, page * pageSize).map(product => `
    <tr>
      <td><button class="model" data-detail="${product.model}">${product.model}</button><span class="maker">${product.brand}${product.orderableCount ? " · " + product.orderableCount.toLocaleString("zh-CN") + " 条原厂料号" : ""}</span></td>
      <td><span class="tag" data-type="${product.type}">${product.type}</span></td>
      <td class="frequency">${frequency(product)}</td>
      <td>${datasheetLink(product)}</td>
      <td><div class="row-actions"><button class="add" data-add="${product.model}" aria-label="加入清单 ${product.model}">＋ 加入清单</button><a class="doc" href="${taobao(product)}" target="_blank" rel="noopener noreferrer" aria-label="${listing(product) ? "淘宝购买" : "在淘宝查找"} ${product.model}">${listing(product) ? "淘宝购买" : "淘宝"} ↗</a></div></td>
    </tr>`).join("");
  get("empty-state").hidden = filtered.length > 0 || Boolean(orderableStatus);
  get("page-number").textContent = page + " / " + pages;
  get("prev-page").disabled = page <= 1;
  get("next-page").disabled = page >= pages;
  document.querySelectorAll("[data-brand]").forEach(button => {
    button.setAttribute("aria-pressed", String(brands.has(button.dataset.brand)));
  });
}

function refreshCatalog() {
  page = 1;
  searchOrderable();
  renderCatalog();
}

function resetFilters() {
  document.querySelectorAll(".filters input").forEach(input => { input.checked = false; });
  get("catalog-query").value = "";
  get("hero-query").value = "";
  get("band").value = "";
  refreshCatalog();
}

function jumpToCatalog() {
  if (location.hash !== "#catalog") location.hash = "catalog";
  else get("catalog").scrollIntoView();
}

function applySearch(query) {
  resetFilters();
  get("hero-query").value = query;
  get("catalog-query").value = query;
  refreshCatalog();
  jumpToCatalog();
}

// Full SiTime ordering codes only. The catalog index omits the frequency decimal.
const taobaoListings = new Map([
  ["SIT1602AC-22-25E-50000000", "https://item.taobao.com/item.htm?id=1091135854242&skuId=6148064361245"],
  ["SIT1602AC-22-33E-50000000", "https://item.taobao.com/item.htm?id=1091135854242&skuId=6148064361246"],
]);

function listing(product) {
  const key = product.model.toUpperCase().replace(/(\d)\.(\d{6})$/, "$1$2");
  return (product.brand === "SiTime" && taobaoListings.get(key)) || product.taobaoUrl;
}

function taobao(product) {
  return listing(product) ?? "https://s.taobao.com/search?q=" + encodeURIComponent(product.brand + " " + product.model + " 晶振");
}

function saveCart() {
  get("cart-count").textContent = [...cart.values()].reduce((total, quantity) => total + quantity, 0);
  try {
    localStorage.setItem(cartStorageKey, JSON.stringify(Object.fromEntries(cart)));
  } catch {
    // The list is still available until the page is closed.
  }
}

function notify(message) {
  clearTimeout(toastTimeout);
  get("toast").textContent = message;
  get("toast").hidden = false;
  toastTimeout = setTimeout(() => { get("toast").hidden = true; }, 2500);
}

function addToCart(model) {
  cart.set(model, Math.min(maxQuantity, (cart.get(model) ?? 0) + 1));
  saveCart();
  notify(model + " 已加入采购清单");
}

const closeButton = '<button class="close" data-close aria-label="关闭">×</button>';

function showDetail(product) {
  get("detail-content").innerHTML = `
    <div class="dialog-head"><div><h2 id="detail-title">${product.model}</h2><p>${product.brand} · ${product.type}</p></div>${closeButton}</div>
    <div class="dialog-body"><p>${escapeHtml(product.summary)}</p><dl><dt>产品型号</dt><dd>${product.model}</dd><dt>频率</dt><dd>${frequency(product)}</dd><dt>规格资料</dt><dd>${datasheetLink(product)}</dd>${product.orderable && product.datasheetUrl ? `<dt>原厂订购页</dt><dd><a class="doc" href="${escapeHtml(product.url)}" target="_blank" rel="noopener noreferrer">查看原厂料号 ↗</a></dd>` : ""}</dl><p>订购前请按具体后缀核对所需频率、封装、电压及原厂规格书版本。</p></div>
    <div class="dialog-actions">${product.orderable ? "" : `<a class="outline" href="guide.html?section=products&amp;sku=${encodeURIComponent(product.model)}">型号详情页</a>`}<a class="outline" href="guide.html?section=service&amp;topic=sample&amp;model=${encodeURIComponent(product.model)}">申请样品</a><button class="primary" data-add="${product.model}">加入采购清单</button><a class="outline" href="${taobao(product)}" target="_blank" rel="noopener noreferrer">${listing(product) ? "淘宝购买" : "淘宝搜索"} ↗</a>${product.orderableCount ? `<button class="outline" data-browse-parts="${product.model}">查看订购料号</button>` : ""}</div>`;
  get("detail-dialog").showModal();
}

function renderCart() {
  const items = [...cart].map(([model, quantity]) => {
    const product = productByModel(model);
    return `<li><div><strong>${model}</strong><span class="maker">${product.brand}</span></div>
      <label>数量<input data-quantity="${model}" aria-label="${model} 数量" type="number" min="1" max="${maxQuantity}" step="1" value="${quantity}" required></label>
      <a class="doc" href="${taobao(product)}" target="_blank" rel="noopener noreferrer">${listing(product) ? "淘宝购买" : "淘宝"} ↗</a>
      <button class="outline" data-remove="${model}" aria-label="移除 ${model}">移除</button></li>`;
  }).join("");
  get("cart-content").innerHTML = `
    <div class="dialog-head"><div><h2 id="cart-title">采购清单</h2><p>保存所需型号和数量，便于询价或前往淘宝采购。</p></div>${closeButton}</div>
    <div class="dialog-body">${items ? '<ul class="cart-items">' + items + '</ul><p>导出的清单保存在你的设备上。</p>' : "<p>采购清单为空。请从产品目录添加所需型号。</p>"}</div>
    <div class="dialog-actions">${items ? '<button class="primary" id="export-cart">导出采购清单</button>' : ""}<button class="outline" data-close>继续选型</button></div>`;
  get("export-cart")?.addEventListener("click", exportCart);
}

function openCart() {
  renderCart();
  get("cart-dialog").showModal();
}

function exportCart() {
  const rows = [...cart].map(([model, quantity]) => {
    const product = productByModel(model);
    return [model, product.brand, quantity, taobao(product)].join(",");
  });
  const file = new Blob(["\uFEFF型号,品牌,数量,淘宝链接\r\n" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "fastime-采购清单.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const { add, detail, query, brand, remove, close, browseParts } = button.dataset;
  if (add) addToCart(add);
  if (detail) showDetail(productByModel(detail));
  if (query) applySearch(query);
  if (browseParts) {
    get("detail-dialog").close();
    applySearch(browseParts + "*");
  }
  if (brand) {
    resetFilters();
    get("brand-filters").querySelector('input[value="' + brand + '"]').checked = true;
    refreshCatalog();
    jumpToCatalog();
  }
  if (remove) {
    cart.delete(remove);
    saveCart();
    renderCart();
    get("cart-dialog").querySelector("[data-close]").focus();
  }
  if (close !== undefined) button.closest("dialog").close();
});

get("cart-dialog").addEventListener("change", event => {
  const input = event.target;
  const model = input.dataset.quantity;
  if (!model) return;
  const quantity = input.valueAsNumber;
  if (input.validity.valid) {
    cart.set(model, quantity);
    saveCart();
  } else {
    input.value = cart.get(model);
  }
});
get("hero-search").addEventListener("submit", event => {
  event.preventDefault();
  applySearch(get("hero-query").value.trim());
});
get("catalog-query").addEventListener("input", refreshCatalog);
get("band").addEventListener("change", refreshCatalog);
get("only-datasheets").addEventListener("change", refreshCatalog);
get("datasheet-catalog").addEventListener("click", () => {
  resetFilters();
  get("only-datasheets").checked = true;
  refreshCatalog();
});
get("clear-filters").addEventListener("click", resetFilters);
get("empty-reset").addEventListener("click", resetFilters);
get("prev-page").addEventListener("click", () => { page--; renderCatalog(); });
get("next-page").addEventListener("click", () => { page++; renderCatalog(); });
get("open-cart").addEventListener("click", openCart);
get("support-cart").addEventListener("click", openCart);
get("quick-cart").addEventListener("click", openCart);
function openLinkedCart() {
  if (location.hash === "#purchase-list" && !get("cart-dialog").open) openCart();
}
window.addEventListener("hashchange", openLinkedCart);
get("cart-dialog").addEventListener("close", () => {
  if (location.hash === "#purchase-list") history.replaceState(null, "", "#catalog");
});
mountFilters("category-filters", "type");
mountFilters("brand-filters", "brand");
const initial = new URLSearchParams(location.search);
for (const [parameter, container] of [["type","category-filters"], ["brand","brand-filters"]]) {
  const values = initial.getAll(parameter);
  for (const option of get(container).querySelectorAll("input")) option.checked = values.includes(option.value);
}
get("catalog-query").value = initial.get("q") || "";
get("only-datasheets").checked = initial.get("pdf") === "1";
saveCart();
refreshCatalog();
openLinkedCart();
