import { Link } from "react-router";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";
import { Honest } from "./CongressPole";
import { useMyState } from "./data";
import { StateLink } from "./lists";
import { PLACES, poleOf } from "./places";

/** Which state's pole to go to. The one that is picked is remembered. */
export function PickState() {
  const mine = useMyState();
  return (
    <Scene
      here=""
      beside={
        <div className="statement">
          <WoodType as="h1" height={0.54}>
            How did your people in Congress vote?
          </WoodType>{" "}
          <p>
            Pick your state. Every vote in the House and the Senate goes up on
            its pole, with a tab for each member it sent there.
          </p>
          {mine && (
            <p>
              <Link to={poleOf(mine)} className="font-bold underline">
                Back to {mine.name}
              </Link>
            </p>
          )}
        </div>
      }
    >
      <title>Congress, by state | Take One</title>
      <Notice name="where do you live" paper="canary" className="pick">
        <WoodType as="h2" className="toner" height={0.2} maxLines={1}>
          Where do you live?
        </WoodType>
        <States of={PLACES.filter(({ isState }) => isState)} />
        <h3>D.C. and the territories</h3>
        <States of={PLACES.filter(({ isState }) => !isState)} />
      </Notice>
      <Notice name="where it is from" torn="bottom">
        <Honest />
      </Notice>
    </Scene>
  );
}

function States({ of }: { of: typeof PLACES }) {
  const mine = useMyState();
  return (
    <ul>
      {of.map((place) => (
        <li key={place.code}>
          <StateLink place={place} here={mine} />
        </li>
      ))}
    </ul>
  );
}
