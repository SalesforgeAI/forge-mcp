/** The products this server has tools for, each with its own API key; Salesforge's key also covers Multichannel. */
export const PRODUCTS = ["salesforge", "primeforge", "infraforge", "leadsforge", "warmforge", "mailforge", "calendio"] as const;

export type Product = (typeof PRODUCTS)[number];

/** A product's name as users see it. */
export function productName(product: Product): string {
  return product[0].toUpperCase() + product.slice(1);
}

/** The product a tool belongs to: the one its name starts with, or Salesforge, whose tools have no prefix. */
export function toolProduct(tool: string): Product | undefined {
  if (!/^[a-z]+(_[a-z0-9]+)+$/.test(tool)) return undefined;
  return PRODUCTS.find((product) => tool.startsWith(`${product}_`)) ?? "salesforge";
}
