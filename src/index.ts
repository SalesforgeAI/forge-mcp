#!/usr/bin/env node

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { SalesforgeClient } from "./client.js";
import { ApiClient } from "./api-client.js";
import { createServer, ProductClients } from "./server.js";

function buildClients(getClientName: () => string | undefined): ProductClients {
  const clients: ProductClients = {};

  const sfKey = process.env.SALESFORGE_API_KEY;
  if (sfKey) clients.salesforge = new SalesforgeClient(sfKey, getClientName);

  const pfKey = process.env.PRIMEFORGE_API_KEY;
  if (pfKey) clients.primeforge = new ApiClient(pfKey, "https://api.primeforge.ai/public", "PrimeForge", getClientName);

  const lfKey = process.env.LEADSFORGE_API_KEY;
  if (lfKey) clients.leadsforge = new ApiClient(lfKey, "https://api.leadsforge.ai/public/v1", "LeadsForge", getClientName);

  const ifKey = process.env.INFRAFORGE_API_KEY;
  if (ifKey) clients.infraforge = new ApiClient(ifKey, "https://api.infraforge.ai/public", "InfraForge", getClientName);

  const wfKey = process.env.WARMFORGE_API_KEY;
  if (wfKey) clients.warmforge = new ApiClient("Bearer " + wfKey, "https://api.warmforge.ai/public/v1", "WarmForge", getClientName);

  const mfKey = process.env.MAILFORGE_API_KEY;
  if (mfKey) clients.mailforge = new ApiClient(mfKey, "https://api.mailforge.ai/public", "MailForge", getClientName);

  const calKey = process.env.CALENDIO_API_KEY;
  if (calKey) clients.calendio = new ApiClient("Bearer " + calKey, "https://api.calendio.ai/v1", "Calendio");

  return clients;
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
