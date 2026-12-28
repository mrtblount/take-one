// Calls one Convex function from a script and returns its result.
//
// The scripts run on the laptop of whoever is bringing a meeting in. They reach the deployment through
// the Convex CLI, which is signed in as the project's owner, so they can call internal functions and
// need no key of their own.
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * @param {string} fn The function, as "file:name".
 * @param {unknown} [args] Its arguments.
 * @returns {Promise<any>} What it returned.
 */
export async function convexRun(fn, args = {}) {
  // TAKE_ONE_DEPLOYMENT=prod reaches the production deployment. Anything else is the development one.
  const target = process.env.TAKE_ONE_DEPLOYMENT === "prod" ? ["--prod"] : [];
  const { stdout } = await run("npx", ["convex", "run", ...target, fn, JSON.stringify(args)], { maxBuffer: 64 * 1024 * 1024 });
  // The CLI prints the result as JSON, sometimes after log lines, and prints nothing at all for null.
  const start = stdout.search(/^[[{"]|^(null|true|false|-?\d)/m);
  return start === -1 ? null : JSON.parse(stdout.slice(start));
}
