import { Link } from "react-router";
import { useMyState } from "../congress/data";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { streetOf, whose } from "../street/street";
import { WoodType } from "../type/WoodType";

/** An address with nothing at it: a bare pole, and the way back. */
export function Nothing({ title }: { title: string }) {
  const mine = useMyState();
  return (
    <Scene beside={null}>
      <title>Not found | Take One</title>
      <Notice name="nothing here" torn="bottom">
        <WoodType as="h1">{title}</WoodType>
        <p>
          {mine ? (
            <Link to={streetOf(mine)} viewTransition>
              Back to {whose(mine)} street
            </Link>
          ) : (
            <Link to="/">Back to the start</Link>
          )}
        </p>
      </Notice>
    </Scene>
  );
}
