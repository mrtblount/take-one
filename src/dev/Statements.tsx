import { useStreet } from "../data/hooks";
import { Scene } from "../scene/Scene";
import { Statement } from "../scene/Statement";

// Development only. The first sentence on the street, for every pole there is, to see it set for each
// city's name and each length of meeting. The last ones are made up, to be as long as they can get.
export function Component() {
  const street = useStreet() ?? [];
  const [any] = street;
  const longest = any && [
    { ...any, date: "2026-09-30", durationMs: 11 * 3_600_000 + 59 * 60_000 },
    { ...any, date: "2026-05-01", durationMs: 3_600_000 },
  ];
  return (
    <Scene
      beside={
        <div className="grid gap-10">
          {[...street, ...(longest ?? [])].map((pole, i) => (
            <Statement
              key={i}
              meeting={pole}
              city={pole.city.name}
              flyers={pole.flyers}
            />
          ))}
        </div>
      }
    >
      <title>Layout test | Take One</title>
      <div className="h-[2200px]" />
    </Scene>
  );
}
