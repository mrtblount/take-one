// The transcript reader: plain code that reads a word-timed transcript of a council meeting and works
// out every roll-call vote. No Convex or Node imports, and no model calls, anywhere under this folder.

export type * from "./types";

export { findRollCalls } from "./rollcalls";
export { dayOf, rosterOn, seatedOn } from "./roster";
export type { Seated } from "./roster";
export { outcomeWord, readMeeting, saysPassed, toExport } from "./read";
export { findTurns } from "./turns";
export { checkLinkProposal } from "./proposal";
export { answerOf } from "./answers";
export { matchClerkRows, normaliseClerkRecord, clerkAnswer, notAdoptedThere, putsOff, sameVote, turnsDown, voteKind, memberForClerkName } from "./match";
export type { ClerkItem, ClerkMatch, ClerkRow, ClerkVote } from "./match";
