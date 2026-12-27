import { Link, useLocation } from "react-router";
import type { PoleSummary, Stage } from "../../convex/views";
import { usePole } from "../data/hooks";
import { meetingsOf, townsOn } from "../data/towns";
import { Meeting } from "../pages/PolePage";
import { Distance } from "../scene/Distance";
import { Notice } from "../scene/Notice";
import { Rooftops } from "../scene/Rooftops";
import { MeetingList } from "../signs/lists";

// Development only. Streets that the real data does not have yet: towns out of films and plays, and
// meetings that never happened. Nothing here is a record of anything.
const TOWNS = {
  pawnee: ["Pawnee", "IN"],
  corners: ["Grover’s Corners", "NH"],
  bedford: ["Bedford Falls", "NY"],
  cabot: ["Cabot Cove", "ME"],
  hill: ["Hill Valley", "CA"],
  twin: ["Twin Peaks", "WA"],
  amity: ["Amity Island", "NY"],
  hawkins: ["Hawkins", "IN"],
};
type Name = keyof typeof TOWNS;

/** One town's meetings: a day for each, and the stage it is at when it is not up yet. */
const met = (slug: Name, ...days: (string | [string, Stage])[]) =>
  days.map((day, i): PoleSummary => {
    const [date, stage] =
      typeof day === "string" ? ([day, "posted"] as const) : day;
    const [name, state] = TOWNS[slug];
    return {
      key: `${slug}-${date}`,
      city: { slug, name, state },
      date,
      title: "City Council",
      durationMs: (187 - i * 13) * 60_000,
      stage,
      flyers: stage === "posted" ? 5 + ((name.length + i) % 6) : 0,
      tabs: 0,
      torn: 0,
      lead: null,
    };
  });
const WEEKLY = [
  "2027-01-04",
  "2026-12-21",
  "2026-12-14",
  "2026-12-07",
  "2026-11-30",
  "2026-11-23",
  "2026-11-16",
];
const FORTNIGHTLY = ["2026-12-16", "2026-12-02", "2026-11-18"];

const STREETS: { name: string; street: PoleSummary[]; here?: string }[] = [
  {
    name: "Eight cities",
    street: [
      ...met("pawnee", "2026-12-21"),
      ...met("corners", "2026-12-20"),
      ...met("bedford", "2026-12-19"),
      ...met("cabot", "2026-12-18"),
      ...met("hill", "2026-12-17"),
      ...met("twin", "2026-12-16"),
      ...met("amity", "2026-12-15"),
      ...met("hawkins", ["2026-12-14", "cutting"]),
    ],
  },
  {
    name: "Every city has a long history",
    street: [
      ...met("pawnee", ...WEEKLY),
      ...met("corners", ...WEEKLY.slice(1)),
      ...met("bedford", ...WEEKLY.slice(1)),
      ...met("cabot", ...WEEKLY.slice(1)),
      ...met("hill", ...FORTNIGHTLY),
      ...met("twin", ...FORTNIGHTLY),
    ],
    here: "pawnee-2026-12-07",
  },
  {
    name: "A newer meeting going up in every city",
    street: [
      ...met("pawnee", ["2026-12-28", "writing"], "2026-12-21", "2026-12-14"),
      ...met("corners", ["2026-12-27", "cutting"], ...FORTNIGHTLY),
      ...met("cabot", ["2026-12-27", "cutting"], ...FORTNIGHTLY.slice(1)),
      ...met("hill", ["2026-12-27", "cutting"], ...FORTNIGHTLY.slice(2)),
    ],
  },
  {
    name: "At the pole of the meeting that is going up",
    street: [
      ...met("pawnee", ["2026-12-28", "writing"], "2026-12-21", "2026-12-14"),
      ...met("corners", "2026-12-16", "2026-12-02"),
      ...met("cabot", "2026-12-15", "2026-12-01", "2026-11-17"),
    ],
    here: "pawnee-2026-12-28",
  },
  {
    name: "Three cities with nothing up yet",
    street: [
      ...met("pawnee", "2026-12-21"),
      ...met("corners", ["2026-12-27", "listening"]),
      ...met("cabot", ["2026-12-26", "reading"]),
      ...met("hill", ["2026-12-25", "cutting"]),
    ],
  },
  {
    name: "One other city",
    street: [...met("pawnee", ...FORTNIGHTLY), ...met("hill", "2026-12-14")],
  },
];

/** /dev/street shows the first of these, and /dev/street#2 the third. */
export function Component() {
  const { hash } = useLocation();
  const { street, here } = STREETS[Number(hash.slice(1))] ?? STREETS[0];
  const [near, ...others] = townsOn(street);
  const now = meetingsOf(near).find(({ key }) => key === here) ?? near.pole;
  const real = usePole("denver-13112");
  return (
    <div className="scene">
      <title>Layout test | Take One</title>
      <Rooftops />
      <div className="pole">
        <div className="beside">
          <div className="beside-words">
            {real && (
              <Meeting
                pole={{
                  ...real,
                  city: { ...real.city, ...now.city },
                  meeting: { ...real.meeting, ...now },
                  stage: now.stage,
                }}
                town={near}
                flyers={now.stage === "posted" ? real.flyers : []}
                busy={now.stage !== "posted"}
              />
            )}
          </div>
        </div>
        <Notice name="made-up streets">
          <p>Layout test. These towns and their meetings are made up.</p>
          <ul className="ruled">
            {STREETS.map(({ name }, i) => (
              <li key={name}>
                <Link to={{ hash: `${i}` }}>{name}</Link>
              </li>
            ))}
          </ul>
        </Notice>
      </div>
      <Distance towns={others} />
      <div className="absolute top-4 right-4 z-10">
        <div className="sign-list" style={{ position: "static" }}>
          <MeetingList town={near} here={now} />
        </div>
      </div>
    </div>
  );
}
