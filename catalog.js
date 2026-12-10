import { publishedParts } from "./data/published-parts.js";
import { officialProducts } from "./data/official-products.js";

// Entries represent product families. Exact orderable suffixes and specifications
// are subject to the manufacturer's configuration and product documentation.
// Set datasheetUrl and taobaoUrl when a verified PDF and a specific listing are available.
const featured = [
  { model: "SiT8008", brand: "SiTime", type: "MEMS 振荡器", low: 1, high: 110, url: "https://www.sitime.com/products/mhz-oscillators/lvcmos-oscillators/sit8008", level: "型号页", summary: "通用可编程 MEMS 时钟振荡器系列。" },
  { model: "DSC1001", brand: "Microchip", type: "MEMS 振荡器", low: 1, high: 150, url: "https://www.microchip.com/en-us/product/DSC1001", level: "型号页", summary: "低功耗 MEMS 时钟振荡器系列。" },
  { model: "TX", brand: "Taitien", type: "TCXO", url: "https://www.taitien.com/", level: "品牌官网", summary: "温度补偿晶体振荡器，参数待核对。" },
  { model: "SiT1532", brand: "SiTime", type: "MEMS 振荡器", low: 0.032768, high: 0.032768, url: "https://www.sitime.com/products/32-khz-mpower-oscillators/32-khz-oscillators/sit1532", level: "型号页", summary: "用于低频时钟的 32.768 kHz MEMS 振荡器系列。" },
  { model: "DSC1121", brand: "Microchip", type: "MEMS 振荡器", low: 2.3, high: 170, url: "https://www.microchip.com/en-us/product/DSC1121", level: "型号页", summary: "低抖动 CMOS 输出 MEMS 振荡器系列。" },
  { model: "XX", brand: "Taitien", type: "石英晶体", url: "https://www.taitien.com/", level: "品牌官网", summary: "贴片石英晶体系列，参数待核对。" },
  { model: "SiT5356", brand: "SiTime", type: "TCXO", url: "https://www.sitime.com/products/precision-oscillators/sit5356", level: "型号页", summary: "精密温补振荡器系列，选型参数待核对。" },
  { model: "DSC400", brand: "Microchip", type: "时钟发生器", url: "https://www.microchip.com/en-us/product/DSC400", level: "型号页", summary: "多输出 MEMS 时钟发生器系列，选型参数待核对。" },
];

const featuredModels = new Set(featured.map(product => product.model.toUpperCase()));
const officialByModel = new Map(officialProducts.map(product => [product.model.toUpperCase(), product]));
export const products = [
  ...featured.map(product => ({ ...product, ...officialByModel.get(product.model.toUpperCase()) })),
  ...officialProducts.filter(product => !featuredModels.has(product.model.toUpperCase())),
].map(product => {
  const codes = publishedParts[product.brand]?.[product.model];
  return codes?.length ? { ...product, codes, orderableCount: (product.orderableCount || 0) + codes.length } : product;
});

export const partFamilies = new Map();
for (const product of products) {
  for (const code of product.codes || []) partFamilies.set(code.toUpperCase(), { code, family: product });
}

export function orderingSource(product, code) {
  if (product?.brand === "Taitien") return product.datasheetUrl || product.url;
  if (product?.brand === "Microchip") {
    return "https://www.microchipdirect.com/product/" + code.split("/").map(encodeURIComponent).join("/");
  }
  return "https://www.sitime.com/parts/" + encodeURIComponent(code.toLowerCase().replaceAll(".",""));
}

export function matchesCatalogTerm(product, term) {
  if (product.model.toLowerCase().includes(term) || product.aliases?.some(name => name.toLowerCase().includes(term))) return true;
  return term.length >= 3 && product.codes?.some(code => code.toLowerCase().includes(term));
}
