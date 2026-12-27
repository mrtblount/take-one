// A council's meetings laid out as a clerk's tally sheet: decisions down the side, members across the
// top. Nothing is worked out here that is not on a flyer already. A box is a tab, and an empty box is empty.
import type { FlyerView, PoleView, TabView, Vote } from "../../convex/views";
import { differs, isBlank } from "../flyer/caveats";
import { VOTE_ORDER } from "../flyer/votes";

export type Voter = { id: string; name: string; lastName: string };

/** One decision that is up, with a box for every member on the sheet. */
export type Row = {
  flyer: FlyerView;
  /** In the order of the sheet's members. Null where the member has no tab on this flyer at all. */
  boxes: (TabView | null)[];
};

/** One meeting day. */
export type Day = {
  key: string;
  date: string;
  durationMs: number;
  rows: Row[];
  /** Decisions that are not on the pole, each with the reasons. They have no votes to show. */
  held: PoleView["held"];
};

export type Sheet = { voters: Voter[]; days: Day[] };

const byName = (a: Voter, b: Voter) =>
  a.lastName.localeCompare(b.lastName) || a.name.localeCompare(b.name);

/** Everyone with a tab on any of these flyers, by last name. */
export function votersOn(flyers: Pick<FlyerView, "tabs">[]): Voter[] {
  const voters = new Map<string, Voter>();
  for (const { tabs } of flyers)
    for (const { memberId: id, memberName: name, lastName } of tabs)
      if (!voters.has(id)) voters.set(id, { id, name, lastName });
  return [...voters.values()].sort(byName);
}

/** The sheet for these meetings, newest first, whatever order they come in. */
export function sheetOf(poles: PoleView[]): Sheet {
  const voters = votersOn(poles.flatMap(({ flyers }) => flyers));
  const days = [...poles]
    .sort((a, b) => b.meeting.date.localeCompare(a.meeting.date))
    .map(({ meeting, flyers, held }): Day => ({
      key: meeting.key,
      date: meeting.date,
      durationMs: meeting.durationMs,
      rows: [...flyers]
        .sort((a, b) => a.order - b.order)
        .map((flyer) => {
          const tabs = new Map(flyer.tabs.map((tab) => [tab.memberId, tab]));
          return { flyer, boxes: voters.map(({ id }) => tabs.get(id) ?? null) };
        }),
      held,
    }));
  return { voters, days };
}

/** The same sheet with only one member on it, and only the decisions they have a tab on. */
export function onlyOf({ voters, days }: Sheet, id: string): Sheet {
  const at = voters.findIndex((voter) => voter.id === id);
  if (at < 0) return { voters: [], days: [] };
  return {
    voters: [voters[at]],
    days: days.map((day) => ({
      ...day,
      rows: day.rows.flatMap(({ flyer, boxes }) =>
        boxes[at] ? [{ flyer, boxes: [boxes[at]] }] : [],
      ),
    })),
  };
}

export type Pile = {
  /** Null for the blank ones, which say nothing about how anyone voted. */
  vote: Vote | null;
  tabs: TabView[];
};

/** The tabs on one line of the sheet, sorted by how they voted, and the blank ones last. */
export function pilesOf(boxes: Row["boxes"]): Pile[] {
  return [...VOTE_ORDER, null].flatMap((vote) => {
    const tabs = boxes.filter((box) => box !== null && box.vote === vote);
    return tabs.length ? [{ vote, tabs: tabs as TabView[] }] : [];
  });
}

export type Totals = {
  decisions: number;
  votes: Partial<Record<Vote, number>>;
  /** Answers that could not be made out. They are counted as nothing else. */
  blank: number;
  /** Votes that are not the same in the clerk's written record. */
  differ: number;
};

/** How often each vote is on this sheet. For a sheet with one member on it, that member's record. */
export function totalsOf({ days }: Sheet): Totals {
  const boxes = days
    .flatMap(({ rows }) => rows.flatMap((row) => row.boxes))
    .filter((box) => box !== null);
  const votes: Totals["votes"] = {};
  for (const { vote } of boxes) if (vote) votes[vote] = (votes[vote] ?? 0) + 1;
  return {
    decisions: days.reduce((sum, { rows }) => sum + rows.length, 0),
    votes,
    blank: boxes.filter(isBlank).length,
    differ: boxes.filter(differs).length,
  };
}
