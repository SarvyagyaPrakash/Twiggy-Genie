import type { McpServer } from "@modelcontextprotocol/server";
import { registerReadTools } from "@/server/mcp/tools/read";

export function registerMcpTools(server: McpServer): void {
  registerReadTools(server);
}
