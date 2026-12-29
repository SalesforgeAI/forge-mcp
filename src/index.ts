#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { ClientNameSource } from "./api-client.js";
import { PRODUCTS } from "./products.js";
import { buildProductClients } from "./product-clients.js";
import { createServer, ProductClients } from "./server.js";

/** One client per product with an API key in the environment, each reporting the MCP client name from `getClientName`. */
function buildClients(getClientName: ClientNameSource): ProductClients {
  return buildProductClients(Object.fromEntries(
    PRODUCTS.map((product) => [product, process.env[`${product.toUpperCase()}_API_KEY`]]),
  ), { getClientName });
}

async function main() {
  const clients = buildClients((): string | undefined => server.server.getClientVersion()?.name);

  if (!clients.salesforge && !clients.primeforge && !clients.leadsforge && !clients.infraforge && !clients.warmforge && !clients.mailforge && !clients.calendio) {
    console.error("Error: At least one API key is required. Set SALESFORGE_API_KEY, PRIMEFORGE_API_KEY, LEADSFORGE_API_KEY, INFRAFORGE_API_KEY, WARMFORGE_API_KEY, MAILFORGE_API_KEY, or CALENDIO_API_KEY.");
    process.exit(1);
  }

  const products = Object.keys(clients).filter((k) => clients[k as keyof ProductClients]);
  console.error(`Forge MCP server starting with: ${products.join(", ")}`);

  const server = createServer(clients);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
