import type { McpServer } from "@modelcontextprotocol/server";
import { registerCartTools } from "@/server/mcp/tools/cart";
import { registerOrderTools } from "@/server/mcp/tools/orders";
import { registerReadTools } from "@/server/mcp/tools/read";

export function registerMcpTools(server: McpServer): void {
  registerReadTools(server);
  registerCartTools(server);
  registerOrderTools(server);
}
