import type { Place } from "../congress/places";
import { WashingtonPole } from "../congress/WashingtonPole";
import { FarPole } from "../scene/FarPole";
import { LegislaturePole } from "../scene/LegislaturePole";
import type { Pole } from "./street";

/** One of the poles along a state's street, whoever it is that votes there. */
export function PoleAlong({ pole, place }: { pole: Pole; place: Place }) {
  if (pole.of === "council") return <FarPole town={pole.town} />;
  if (pole.of === "legislature") return <LegislaturePole place={place} />;
  return <WashingtonPole place={place} />;
}
