import { products } from "./catalog.js";

const symbols = {
  cart: '<circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2 3h3l2.3 12h12l2-8H6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  reset: '<path d="M4 10a8 8 0 1 1 1.5 7M4 4v6h6"/>',
  filter: '<path d="M4 6h16M7 12h10m-7 6h4"/><circle cx="8" cy="6" r="1.5" fill="white"/><circle cx="15" cy="12" r="1.5" fill="white"/>',
  document: '<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>',
};

function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + symbols[name] + "</svg>";
}

document.querySelectorAll("[data-icon]").forEach(element => {
  element.innerHTML = icon(element.dataset.icon);
});

const get = id => document.getElementById(id);
const byModel = new Map(products.map(product => [product.model, product]));
const pageSize = 5;
const cartStorageKey = "fastime-procurement-v1";
const maxQuantity = 999999;
let page = 1;
let toastTimeout;

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(cartStorageKey));
    return new Map(Object.entries(saved ?? {}).filter(([model, quantity]) =>
      byModel.has(model) && Number.isInteger(quantity) && quantity > 0 && quantity <= maxQuantity));
  } catch {
    return new Map();
  }
}

const cart = readCart();

function frequency(product) {
  if (product.low == null) return "待核对";
  if (product.low === product.high) {
    return product.low < 1 ? (product.low * 1000) + " kHz" : product.low + " MHz";
  }
  return product.low + "–" + product.high + " MHz";
}

function datasheetLink(product) {
  const target = product.datasheetUrl ?? product.url;
  const label = product.datasheetUrl ? "规格书" : product.level === "型号页" ? "原厂资料" : product.level;
  return `<a class="doc" href="${target}" target="_blank" rel="noopener noreferrer">${icon("document")} ${label} ↗</a>`;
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
  const search = get("catalog-query").value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const types = selectedFilters("category-filters");
  const brands = selectedFilters("brand-filters");
  const filtered = products.filter(product => {
    const haystack = [product.model, product.brand, product.type, frequency(product), product.summary].join(" ").toLowerCase();
    return search.every(word => haystack.includes(word)) &&
      (!types.size || types.has(product.type)) &&
      (!brands.size || brands.has(product.brand)) &&
      matchesFrequency(product, get("band").value);
  });
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  page = Math.min(page, pages);
  get("result-count").innerHTML = '共 <strong>' + filtered.length + "</strong> 个型号";
  get("product-rows").innerHTML = filtered.slice((page - 1) * pageSize, page * pageSize).map(product => `
    <tr>
      <td><button class="model" data-detail="${product.model}">${product.model}</button><span class="maker">${product.brand}</span></td>
      <td><span class="tag" data-type="${product.type}">${product.type}</span></td>
      <td class="frequency">${frequency(product)}</td>
      <td>${datasheetLink(product)}</td>
      <td><div class="row-actions"><button class="add" data-add="${product.model}" aria-label="加入清单 ${product.model}">＋ 加入清单</button><a class="doc" href="${taobao(product)}" target="_blank" rel="noopener noreferrer" aria-label="在淘宝查找 ${product.model}">淘宝 ↗</a></div></td>
    </tr>`).join("");
  get("empty-state").hidden = filtered.length > 0;
  get("page-number").textContent = page + " / " + pages;
  get("prev-page").disabled = page <= 1;
  get("next-page").disabled = page >= pages;
  document.querySelectorAll("[data-brand]").forEach(button => {
    button.setAttribute("aria-pressed", String(brands.has(button.dataset.brand)));
  });
}

function refreshCatalog() {
  page = 1;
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

function taobao(product) {
  return product.taobaoUrl ?? "https://s.taobao.com/search?q=" + encodeURIComponent(product.brand + " " + product.model + " 晶振");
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
    <div class="dialog-body"><p>${product.summary}</p><dl><dt>型号系列</dt><dd>${product.model}</dd><dt>频率</dt><dd>${frequency(product)}</dd><dt>规格资料</dt><dd>${datasheetLink(product)}</dd></dl><p>订购前请按具体后缀核对所需频率、封装、电压及原厂规格书版本。</p></div>
    <div class="dialog-actions"><button class="primary" data-add="${product.model}">加入采购清单</button><a class="outline" href="${taobao(product)}" target="_blank" rel="noopener noreferrer">${product.taobaoUrl ? "淘宝商品" : "淘宝搜索"} ↗</a></div>`;
  get("detail-dialog").showModal();
}

function renderCart() {
  const items = [...cart].map(([model, quantity]) => {
    const product = byModel.get(model);
    return `<li><div><strong>${model}</strong><span class="maker">${product.brand}</span></div>
      <label>数量<input data-quantity="${model}" aria-label="${model} 数量" type="number" min="1" max="${maxQuantity}" step="1" value="${quantity}" required></label>
      <a class="doc" href="${taobao(product)}" target="_blank" rel="noopener noreferrer">淘宝 ↗</a>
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
  const rows = [...cart].map(([model, quantity]) => [model, byModel.get(model).brand, quantity, taobao(byModel.get(model))].join(","));
  const file = new Blob(["\uFEFF型号,品牌,数量,淘宝搜索\r\n" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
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
  const { add, detail, query, brand, remove, close } = button.dataset;
  if (add) addToCart(add);
  if (detail) showDetail(byModel.get(detail));
  if (query) applySearch(query);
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
get("clear-filters").addEventListener("click", resetFilters);
get("empty-reset").addEventListener("click", resetFilters);
get("prev-page").addEventListener("click", () => { page--; renderCatalog(); });
get("next-page").addEventListener("click", () => { page++; renderCatalog(); });
get("open-cart").addEventListener("click", openCart);
get("support-cart").addEventListener("click", openCart);
mountFilters("category-filters", "type");
mountFilters("brand-filters", "brand");
saveCart();
renderCatalog();
