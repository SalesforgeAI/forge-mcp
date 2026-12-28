import { ApiClient, type ClientNameSource } from "./api-client.js";
import { SalesforgeClient } from "./client.js";
import type { Product } from "./products.js";
import type { ProductClients } from "./server.js";

export type ProductKeys = Partial<Record<Product, string | undefined>>;

export type ProductClientOptions = {
  /** Called when a product rejects a managed key; see isRevokedKey. */
  onUnauthorized?: (product: Product) => void;
  /** Reads the MCP client name each product API is told about, as `X-MCP-Client`. */
  getClientName?: ClientNameSource;
};

/** A product's public API: production unless `<PRODUCT>_API_URL` points at another environment, such as dev. */
function apiUrl(product: Product, production: string): string {
  return process.env[`${product.toUpperCase()}_API_URL`]?.trim() || production;
}

/**
 * One client per product that has a key; how each key is sent is the product API's own convention.
 * `onUnauthorized` is given for managed keys only; see isRevokedKey. `getClientName` is passed to every product.
 */
export function buildProductClients(keys: ProductKeys, { onUnauthorized, getClientName }: ProductClientOptions = {}): ProductClients {
  const on = (product: Product) => onUnauthorized && (() => onUnauthorized(product));
  const clients: ProductClients = {};
  if (keys.salesforge) clients.salesforge = new SalesforgeClient(keys.salesforge, on("salesforge"), getClientName);
  if (keys.primeforge) clients.primeforge = new ApiClient(keys.primeforge, apiUrl("primeforge", "https://api.primeforge.ai/public"), "PrimeForge", on("primeforge"), undefined, getClientName);
  if (keys.leadsforge) clients.leadsforge = new ApiClient(keys.leadsforge, apiUrl("leadsforge", "https://api.leadsforge.ai/public/v1"), "LeadsForge", on("leadsforge"), undefined, getClientName);
  if (keys.infraforge) clients.infraforge = new ApiClient(keys.infraforge, apiUrl("infraforge", "https://api.infraforge.ai/public"), "InfraForge", on("infraforge"), undefined, getClientName);
  if (keys.warmforge) clients.warmforge = new ApiClient("Bearer " + keys.warmforge, apiUrl("warmforge", "https://api.warmforge.ai/public/v1"), "WarmForge", on("warmforge"), undefined, getClientName);
  if (keys.mailforge) clients.mailforge = new ApiClient(keys.mailforge, apiUrl("mailforge", "https://api.mailforge.ai/public"), "MailForge", on("mailforge"), undefined, getClientName);
  if (keys.calendio) clients.calendio = new ApiClient("Bearer " + keys.calendio, apiUrl("calendio", "https://api.calendio.ai/v1"), "Calendio", on("calendio"), undefined, getClientName);
  return clients;
}
