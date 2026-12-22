import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";

const args = process.argv.slice(2);
const client = args[0] === "--client";
const test = args[0] === "--test";
if (args.length > 1 || (args.length && !client && !test) || !process.env.npm_execpath) {
  console.error("Usage: pnpm demo [--client]");
  process.exit(1);
}
if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.NODE_ENV === "production") {
  console.error("Run the demo locally in a development shell.");
  process.exit(1);
}

const database = test ? "out/e2e-" + randomUUID() : client ? "data/kelvin" : "data/demo";
const env = {
  ...process.env,
  DATABASE_URL: "file:./" + database + ".db",
  DATABASE_AUTH_TOKEN: "",
  KELVIN_LOCAL_CLIENT: client ? "1" : "0",
  AI_ENABLED: "false",
  OPENAI_API_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
};

// pnpm can be a standalone executable or a Node entry point.
const pnpm = process.env.npm_execpath;
function run(...args) {
  const js = /\.[cm]?js$/i.test(pnpm);
  const child = spawnSync(js ? process.execPath : pnpm, js ? [pnpm, ...args] : args, { stdio: "inherit", env });
  if (child.error) console.error("Could not start pnpm.");
  if (child.status !== 0) process.exit(child.status ?? 1);
}

if (!existsSync("node_modules/.bin/next") || !existsSync("node_modules/.bin/tsx")) {
  run("install", "--frozen-lockfile");
}
run("db:migrate");
run("db:seed");
if (test) {
  run("build");
  run("start", "--hostname", "127.0.0.1", "--port", "3101");
} else {
  run("evaluate", ...(client ? ["--client"] : []));
  run("dev", "--hostname", "127.0.0.1");
}
