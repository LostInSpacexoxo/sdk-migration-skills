import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { InputError } from "./venues.js";
const root = fileURLToPath(new URL("../skills/", import.meta.url));
const clients = {
  claude: ".claude",
  cursor: ".cursor",
  codex: ".agents",
  opencode: ".opencode",
};
export function listSkills() {
  return readdirSync(root, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map(({ name }) => ({ name, path: "skills/" + name + "/SKILL.md" }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
export function readSkill(name: string) {
  if (!listSkills().some((s) => s.name === name))
    throw new InputError("Unknown skill");
  return readFileSync(join(root, name, "SKILL.md"), "utf8");
}
export function installSkills(client: string, project: string) {
  if (!Object.hasOwn(clients, client))
    throw new InputError("Unknown agent client");
  const dir = join(project, clients[client as keyof typeof clients], "skills");
  const skills = listSkills();
  if (skills.some(({ name }) => existsSync(join(dir, name))))
    throw new InputError(
      "Existing skill directory found. Review before installing.",
    );
  mkdirSync(dir, { recursive: true });
  return skills.map(({ name }) => {
    cpSync(join(root, name), join(dir, name), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    return { name, client };
  });
}
