import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { parse } from "yaml";
import ts from "typescript";
import { listSkills, readSkill, installSkills, venues } from "../dist/index.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("five discoverable playbooks have actionable bodies and complete mappings", () => {
  const skills = listSkills();
  assert.equal(skills.length, 5);
  for (const { name } of skills) {
    const text = readSkill(name);
    const [, yaml, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/);
    const meta = parse(yaml);
    assert.deepEqual(Object.keys(meta).sort(), ["description", "name"]);
    assert.equal(meta.name, name);
    assert.match(meta.name, /^[a-z0-9-]{1,64}$/);
    assert.ok(
      typeof meta.description === "string" && meta.description.length > 40,
    );
    assert.match(body, /^# /m);
    assert.match(body, /^## /m);
    assert.match(body, /^1\. /m);
    assert.ok(
      body.split("\n").filter((line) => line.startsWith("|")).length >= 12,
    );
  }
  const migration = readSkill("ccxt-to-siebly-migration");
  for (const v of Object.values(venues)) {
    const row = migration
      .split("\n")
      .find((line) => line.startsWith("| " + v.sdk + " "));
    assert.ok(row.includes(v.client));
    for (const method of Object.values(v.methods))
      assert.ok(row.includes(method));
  }
  assert.throws(() => readSkill("../package.json"));
});
test("TypeScript playbook snippets compile against installed SDKs", () => {
  const snippets = listSkills().flatMap(({ name }) =>
    [...readSkill(name).matchAll(/```ts\n([\s\S]+?)```/g)].map((m) => m[1]),
  );
  assert.ok(snippets.length >= 3);
  const options = {
    strict: true,
    skipLibCheck: true,
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    noEmit: true,
  };
  const host = ts.createCompilerHost(options);
  const read = host.readFile;
  const files = snippets.map((_, i) =>
    join(process.cwd(), "snippet" + i + ".mts"),
  );
  host.readFile = (file) =>
    files.includes(file) ? snippets[files.indexOf(file)] : read(file);
  const program = ts.createProgram(files, options, host);
  assert.deepEqual(
    ts
      .getPreEmitDiagnostics(program)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")),
    [],
  );
});
test("installers copy exact skills without overwriting existing files", () => {
  const dir = mkdtempSync(join(tmpdir(), "skills-"));
  try {
    for (const [client, folder] of Object.entries({
      claude: ".claude",
      cursor: ".cursor",
      codex: ".agents",
      opencode: ".opencode",
    })) {
      installSkills(client, dir);
      for (const { path, name } of listSkills())
        assert.equal(
          readFileSync(join(dir, folder, path), "utf8"),
          readSkill(name),
        );
      assert.throws(() => installSkills(client, dir));
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});
test("MCP stdio exposes offline tools only", async () => {
  const client = new Client({ name: "test", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["dist/cli.js", "mcp"],
      }),
    );
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [
      "list_skills",
      "map_symbol",
      "read_skill",
    ]);
    const response = await client.callTool({
      name: "map_symbol",
      arguments: { symbol: "BTC/USDT" },
    });
    assert.equal(JSON.parse(response.content[0].text).length, 10);
  } finally {
    await client.close();
  }
});
