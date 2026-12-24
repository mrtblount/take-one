import { Link } from "react-router";
import { Notice } from "../scene/Notice";
import { Scene } from "../scene/Scene";
import { WoodType } from "../type/WoodType";

/** An address with nothing at it: a bare pole, and the way back. */
export function Nothing({ title }: { title: string }) {
  return (
    <Scene beside={null}>
      <title>Not found | Take One</title>
      <Notice name="nothing here" torn="bottom">
        <WoodType as="h1">{title}</WoodType>
        <p>
          <Link to="/">Back to the street</Link>
        </p>
      </Notice>
    </Scene>
  );
}
