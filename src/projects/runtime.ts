import path from "node:path";
import fs from "node:fs/promises";
import { Config, Engine, roles, fail } from "../contracts/types.js";
import { atomic, realDirectory } from "../storage/store.js";
import { agySettings, injectedSkills } from "../config.js";
import { studio } from "../agents/studio.js";

// Broker-owned metadata only. Never rewrite PRD/design, credentials or Claude settings.
export async function prepareRuntime(
  c: Config,
  directory: string,
  mode: "claude-native" | "pm-led" | "legacy" = "claude-native",
  engine: Engine = "claude",
  // The agy model and effort recorded on the run, when they are known.
  pm?: { model: string; effort: string },
) {
  if ((await fs.realpath(directory)) !== directory)
    fail("unsafe_path", "Symlink project refused");
  await realDirectory(path.join(directory, "app"));
  const file = path.join(directory, "homepage-runtime.json");
  if (engine === "agy") {
    // No Claude plugin, skills or Higgsfield: agy builds with its own tools.
    const agy = { ...agySettings(c), ...pm };
    const runtime = {
      schema_version: 1,
      session: c.session,
      engine,
      model: agy.model,
      effort: agy.effort,
      roles: ["pm"],
      orchestration: {
        mode,
        bootstrap: "pm",
        herdr_agents: 1,
        agent_kind: "agy",
        permission_mode: agy.mode,
        workflow: ["direction", "first-screen", "build-out"],
        builder: "pm",
        reporting: "pm",
      },
      max_projects: c.maxProjects,
      start_mode: c.autoStart ? "queue" : "explicit",
      skills: [],
      images: { tool: "generate_image", credentials: "inherited-not-copied" },
      source: path.join(directory, "app"),
      preview: "localhost",
    };
    await atomic(file, JSON.stringify(runtime, null, 2) + "\n");
    return { file, ...runtime };
  }
  const runtime = {
    schema_version: 1,
    session: c.session,
    model: c.model,
    effort: c.effort,
    roles: mode === "claude-native" ? ["pm"] : [...roles],
    orchestration:
      mode === "claude-native"
        ? {
            mode,
            bootstrap: "pm",
            herdr_agents: 1,
            plugin: { name: "homepage-studio", path: studio.dir },
            workflow: ["direction", "first-screen", "build-out"],
            builder: "pm",
            reporting: "pm",
          }
        : {
            mode,
            bootstrap: "pm",
            team_request: "report:team-create",
            workers: ["developer", "designer"],
            max_agents: 3,
          },
    max_projects: c.maxProjects,
    start_mode: c.autoStart ? "queue" : "explicit",
    skills: injectedSkills(c, mode),
    higgsfield: {
      transport: c.mcp ? "broker-stdio" : "claude-installed",
      credentials: "inherited-not-copied",
    },
    source: path.join(directory, "app"),
    preview: "localhost",
  };
  await atomic(file, JSON.stringify(runtime, null, 2) + "\n");
  return { file, ...runtime };
}
