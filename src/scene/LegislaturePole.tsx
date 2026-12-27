import type { Place } from "../congress/places";
import { widthOnSign } from "../type/signs";
import { PoleName } from "./PoleName";
import { Wood } from "./Wood";

/** Where a state's own legislature will be. The pole is there and nothing is on it, so it goes nowhere. */
export function LegislaturePole({ place: { name } }: { place: Place }) {
  return (
    <li
      className="far-pole"
      data-bare
      style={{ "--wide": widthOnSign({ name, state: "" }).toFixed(2) }}
    >
      <Wood name={name} flyers={0} />
      <PoleName id="legislature" name={name} body="State legislature" />{" "}
      <span className="plate">Not up yet</span>
    </li>
  );
}
