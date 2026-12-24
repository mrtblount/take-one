// Stands in for the backend until the pages read live queries. Denver is one real decision, cut by
// hand from the real recording. The other two poles are up, with nothing on them yet.
import type { PoleSummary, PoleView } from "../../convex/views";
import denver from "../fixtures/denver-13100.json";
import { pageOf } from "./pages";

const pittsburgh: PoleView = {
  city: {
    slug: "pittsburgh",
    name: "Pittsburgh",
    state: "PA",
    body: "City Council",
    seats: 9,
  },
  meeting: {
    key: "pittsburgh-12187",
    date: "2026-12-17",
    title: "City Council",
    durationMs: 6_406_000,
    sourceUrl:
      "https://pittsburgh.legistar.com/MeetingDetail.aspx?LEGID=12187&GID=115",
    playerUrl: "https://pittsburgh.granicus.com/player/clip/7965",
  },
  members: [],
  flyers: [],
  held: [],
  takeFirst: null,
};

const oakland: PoleView = {
  city: {
    slug: "oakland",
    name: "Oakland",
    state: "CA",
    body: "City Council",
    seats: 8,
  },
  meeting: {
    key: "oakland-9622",
    date: "2026-12-01",
    title: "City Council",
    durationMs: 15_591_000,
    sourceUrl:
      "https://oakland.legistar.com/MeetingDetail.aspx?LEGID=9622&GID=134",
    playerUrl: "https://oakland.granicus.com/player/clip/7918",
  },
  members: [],
  flyers: [],
  held: [],
  takeFirst: null,
};

export const poles: PoleView[] = [denver as PoleView, pittsburgh, oakland];

const summarise = ({ city, meeting, flyers }: PoleView): PoleSummary => {
  const [lead] = flyers;
  return {
    key: meeting.key,
    city: { slug: city.slug, name: city.name, state: city.state },
    date: meeting.date,
    title: meeting.title,
    durationMs: meeting.durationMs,
    flyers: flyers.length,
    tabs: flyers.reduce((sum, flyer) => sum + flyer.tabs.length, 0),
    torn: flyers.reduce((sum, flyer) => sum + flyer.tornTotal, 0),
    lead: flyers.length
      ? {
          headline: lead.headline,
          outcomeWord: lead.outcome.word,
          ayes: lead.outcome.ayes,
          noes: lead.outcome.noes,
        }
      : null,
  };
};

export const street: PoleSummary[] = poles.map(summarise);

export const tabPages = new Map(
  poles.flatMap((pole) =>
    pole.flyers.flatMap((flyer) =>
      flyer.tabs.map((tab) => [tab.id, pageOf(pole, flyer, tab)]),
    ),
  ),
);
