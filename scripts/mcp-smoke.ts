import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

async function main() {
  const rawUrl = process.argv[2];
  const token = process.env.TWIGGY_TOKEN?.trim();

  if (!rawUrl) {
    console.error("Usage: npx tsx scripts/mcp-smoke.ts <base-url-or-mcp-url>");
    process.exit(1);
  }
  if (!token) {
    console.error("TWIGGY_TOKEN environment variable is required.");
    process.exit(1);
  }

  const normalized = rawUrl.replace(/\/+$/, "");
  const mcpUrl = new URL(normalized.endsWith("/mcp") ? normalized : `${normalized}/mcp`);

  const client = new Client({ name: "twiggy-mcp-smoke", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const t0 = performance.now();
  await client.connect(transport);
  const { tools } = await client.listTools();
  const profile = await client.callTool({ name: "get_profile", arguments: {} });
  const search = await client.callTool({
    name: "search_restaurants",
    arguments: { limit: 3 },
  });
  const menu = await client.callTool({
    name: "get_menu",
    arguments: { restaurant_id: "R001" },
  });
  const elapsedMs = Math.round(performance.now() - t0);

  const profileData = profile.structuredContent as { city?: string; diet?: string } | undefined;
  const searchData = search.structuredContent as { restaurants?: unknown[] } | undefined;
  const menuData = menu.structuredContent as { dishes?: unknown[] } | undefined;

  console.log(
    JSON.stringify({
      ok: true,
      url: mcpUrl.toString(),
      tools_count: tools.length,
      profile_city: profileData?.city ?? null,
      profile_diet: profileData?.diet ?? null,
      search_restaurants_count: searchData?.restaurants?.length ?? 0,
      menu_r001_dishes: menuData?.dishes?.length ?? 0,
      elapsed_ms: elapsedMs,
    })
  );

  await transport.close();
}

main().catch((err) => {
  console.error("MCP smoke failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
