// The tools an agent is offered, in the order it is told about them. None can change anything.
//
// A tool is one entry in a list: its name, what a model that has never seen the app is told about it,
// the shape of what it takes and gives, and the function that answers (shapes.ts). Adding a tool is
// adding an entry to council.ts or congress.ts. Adding a new kind of record is adding its list here.
import { CONGRESS } from "./congress";
import { COUNCIL } from "./council";
import type { Tool } from "./shapes";

export const TOOLS: Tool[] = [...COUNCIL, ...CONGRESS];
