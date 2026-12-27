import type { Place } from "../congress/places";
import { widthOnSign } from "../type/signs";
import { Wood } from "./FarPole";
import { PoleName } from "./PoleName";

/** Where a state's own legislature will be. The pole is there and nothing is on it, so it goes nowhere. */
export function LegislaturePole({ place: { name } }: { place: Place }) {
  return (
    <li
      className="far-pole"
      data-bare
      style={{ "--wide": widthOnSign({ name, state: "" }).toFixed(2) }}
    >
      <Wood pole={{ key: name, flyers: 0 }} />
      <PoleName name={name} body="State legislature" />{" "}
      <span className="plate">Not up yet</span>
    </li>
  );
}
