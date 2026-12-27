// Reads a fixture from tests/fixtures/congress. They are the chambers' own published files.
// A name ending in "-cut" is a real file with most of its members' lines taken out to keep it small.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const fixture = (name: string) => readFileSync(join(here, "../fixtures/congress", name), "utf8");
