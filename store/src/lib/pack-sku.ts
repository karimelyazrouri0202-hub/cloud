/*
 * Packs of COD Services: two products it sends under one code. Without server code, so that it can be used anywhere.
 */

/** One product of an order. `pack`: the other product of its pack and the pack's code, set on its page. */
export type PackItem = {
  productId?: number | null;
  name: string;
  sku: string | null;
  quantity: number;
  pack?: { product: number; sku: string } | null;
};

/** What the platform has to send: a code and how many of it. */
export type SkuLine = { name: string; sku: string | null; quantity: number };

/**
 * The codes of an order, with one of each product of a pack replaced by one piece of the pack's code. What is left
 * keeps its own code: 2 × A + 1 × B → 1 pack + 1 × A.
 */
export function withPacks(items: PackItem[]): SkuLine[] {
  const left = items.map((item) => ({ ...item }));
  const count = (product: number) => left.reduce((sum, i) => sum + (i.productId === product ? i.quantity : 0), 0);
  const take = (product: number, quantity: number) => {
    for (const item of left) {
      if (item.productId !== product) continue;
      const taken = Math.min(item.quantity, quantity);
      item.quantity -= taken;
      quantity -= taken;
    }
  };

  const packs: SkuLine[] = [];
  for (const { productId, name, pack } of items) {
    if (!productId || !pack?.sku || pack.product === productId) continue;
    const quantity = Math.min(count(productId), count(pack.product));
    if (quantity === 0) continue;
    take(productId, quantity);
    take(pack.product, quantity);
    packs.push({ name, sku: pack.sku, quantity });
  }
  return [...packs, ...left.filter((i) => i.quantity > 0).map(({ name, sku, quantity }) => ({ name, sku, quantity }))];
}
