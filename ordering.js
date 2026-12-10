// Shared, source-backed indexes used by the selector and series detail pages.
export const partIndexes = new Map();
const requests = new Map();

export async function loadOrderingCodes(family) {
  if (!/^[a-z0-9]+$/.test(family)) throw new Error("invalid ordering family");
  if (partIndexes.has(family)) return partIndexes.get(family);
  if (!requests.has(family)) {
    const pending = fetch("data/sitime-parts/" + family + ".txt").then(async response => {
      if (!response.ok) throw new Error("ordering index unavailable");
      const codes = (await response.text()).split(/\r?\n/).filter(Boolean);
      partIndexes.set(family,codes);
      return codes;
    }).finally(() => requests.delete(family));
    requests.set(family,pending);
  }
  return requests.get(family);
}
