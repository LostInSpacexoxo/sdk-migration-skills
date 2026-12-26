import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { listSkills, readSkill } from "./skills.js";
import { mapSymbol } from "./venues.js";

export async function serve() {
  const server = new McpServer({
    name: "sdk-migration-skills",
    version: "0.1.0",
  });
  const reply = (text: string) => ({
    content: [{ type: "text" as const, text }],
  });
  server.registerTool(
    "list_skills",
    { description: "List bundled migration playbooks" },
    () => reply(JSON.stringify(listSkills())),
  );
  server.registerTool(
    "read_skill",
    {
      description: "Read a bundled migration playbook",
      inputSchema: { name: z.string() },
    },
    ({ name }) => reply(readSkill(name)),
  );
  server.registerTool(
    "map_symbol",
    {
      description: "Map a CCXT symbol to native SDK formats offline",
      inputSchema: {
        symbol: z.string(),
        market: z.enum(["spot", "perp"]).optional(),
        exchange: z.string().optional(),
      },
    },
    ({ symbol, market, exchange }) =>
      reply(JSON.stringify(mapSymbol(symbol, market, exchange))),
  );
  await server.connect(new StdioServerTransport());
}
