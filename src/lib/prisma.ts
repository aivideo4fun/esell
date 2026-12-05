import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { getCloudflareContext } from "@opennextjs/cloudflare";

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  return new PrismaClient({
    adapter: new PrismaNeon({ connectionString }),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

// Avoid sharing a Neon WebSocket pool between independent Worker requests.
const requestClients = new WeakMap<object, PrismaClient>();
const local = globalThis as unknown as { prisma?: PrismaClient };
function getClient(): PrismaClient {
  let ctx: object | undefined;
  try { ctx = getCloudflareContext().ctx; } catch { /* Node.js or Next build */ }
  if (ctx) {
    let client = requestClients.get(ctx);
    if (!client) {
      client = createClient();
      requestClients.set(ctx, client);
    }
    return client;
  }
  return local.prisma ?? (local.prisma = createClient());
}

// Delay database initialization until a query is actually requested.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getClient();
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
