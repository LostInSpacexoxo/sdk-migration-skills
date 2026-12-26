import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const cwd = mkdtempSync(join(tmpdir(), "migration-pack-"));
const run = (bin, args) =>
  execFileSync(bin, args, { cwd, encoding: "utf8", timeout: 120000 });
try {
  const tarball = execFileSync(
    "npm",
    ["pack", "--silent", "--pack-destination", cwd],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")
    .at(-1);
  const files = run("tar", ["-tzf", tarball])
    .trim()
    .split("\n")
    .map((name) => name.replace(/^package\//, ""));
  for (const dir of ["skills", "mcp-configs"]) {
    for (const file of readdirSync(dir, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (file.isFile())
        assert.ok(
          files.includes(join(file.parentPath ?? file.path, file.name)),
          file.name,
        );
    }
  }
  for (const name of [
    "LICENSE",
    "package.json",
    "README.md",
    "dist/index.d.ts",
    "dist/cli.js",
  ])
    assert.ok(files.includes(name), name);
  const unsafe =
    /\/(?:home|workspace|Users|tmp|private\/var)\/|[a-z]:\\Users\\|-----BEGIN [^\n]*PRIVATE KEY-----|(?:gh[pousr]|npm)_[A-Za-z0-9]{25,}|(?:api[_-]?(?:secret|key)|password|passphrase|privateKey|accessToken)["']?\s*[:=]\s*["'][^"'\n]{8,}["']/i;
  for (const file of files) {
    assert.match(
      file,
      /^(?:LICENSE|README\.md|package\.json|dist\/[\w-]+(?:\.js|\.d\.ts)|skills\/[\w-]+\/SKILL\.md|mcp-configs\/[\w-]+\.(?:json|toml))$/,
    );
    const content = run("tar", ["-xOzf", tarball, "package/" + file]);
    assert.ok(
      !unsafe.test(content),
      "Check credentials or local paths in " + file,
    );
    if (!file.startsWith("dist/") && file !== "package.json")
      assert.equal(content, readFileSync(file, "utf8"));
  }
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({ name: "pack-smoke", private: true }),
  );
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "./" + tarball,
  ]);
  const cli = join(cwd, "node_modules", ".bin", "sdk-migration-skills");
  assert.match(run(cli, ["--help"]), /verify-order/);
  assert.equal(
    JSON.parse(run(cli, ["list-skills", "--format", "json"])).length,
    5,
  );
  run(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {mapSymbol,verifyOrder} from 'sdk-migration-skills'
 if(mapSymbol('BTC/USDT').length!==10)throw Error()
 const checks=await verifyOrder({exchange:'all',symbol:'BTC/USDT',side:'buy',price:'50000',qty:'0.001'})
 if(checks.length!==10||checks.some(r=>r.mode!=='dry-run'))throw Error()
 `,
  ]);
  console.log(
    tarball,
    files.length,
    "files verified. Installed CLI and ESM checks passed.",
  );
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
