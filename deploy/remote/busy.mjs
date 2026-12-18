#!/usr/bin/env node
// 전환·중지 전에 진행 중인 작업이 있는지 본다. `broker stop`과 같은 규칙(stopBlockers)이다.
// 사용: node busy.mjs <릴리스 폴더>   종료 코드 0 = 한가함/브로커 없음, 3 = 작업 중, 1 = 확인 실패
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

const release = process.argv[2];
if (!release) {
  console.error("usage: busy.mjs <release dir>");
  process.exit(1);
}
const load = (file) =>
  import(pathToFileURL(path.join(release, "dist/src", file)).href);
try {
  const { config, brokerSocket } = await load("config.js");
  const { request } = await load("broker/client.js");
  const { stopBlockers } = await load("cli.js");
  const c = await config(process.env.HOMEPAGE_CONFIG || undefined);
  let status;
  try {
    status = await request(brokerSocket(c), {
      schema_version: 1,
      command_id: randomUUID(),
      type: "status",
      payload: {},
    });
  } catch (e) {
    if (["ENOENT", "ECONNREFUSED"].includes(e.code)) {
      console.log(JSON.stringify({ broker: "stopped", busy: [] }));
      process.exit(0);
    }
    throw e;
  }
  const busy = stopBlockers(status.projects ?? []);
  console.log(
    JSON.stringify({
      broker: "running",
      projects: (status.projects ?? []).length,
      busy,
    }),
  );
  process.exit(busy.length ? 3 : 0);
} catch (e) {
  console.error(`busy check failed: ${e.code ?? e.message}`);
  process.exit(1);
}
