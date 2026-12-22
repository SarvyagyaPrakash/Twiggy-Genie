import type { McpServer } from "@modelcontextprotocol/server";
import { registerCartTools } from "@/server/mcp/tools/cart";
import { registerReadTools } from "@/server/mcp/tools/read";

export function registerMcpTools(server: McpServer): void {
  registerReadTools(server);
  registerCartTools(server);
}
