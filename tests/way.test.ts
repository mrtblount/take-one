import { describe, expect, it } from "vitest";
import { wayTo, type Spot } from "../src/street/way";

const HOME: Spot = { state: null, stands: -1 };
const street = (state = "CO"): Spot => ({ state, stands: -1 });
const pole = (stands: number, day = "2026-12-21", state = "CO"): Spot => ({ state, stands, day });

describe("which way somebody went", () => {
  it("is on to a later pole of the same street, and back to an earlier one", () => {
    expect(wayTo(pole(0), pole(2))).toBe("on");
    expect(wayTo(pole(2), pole(0))).toBe("back");
  });

  it("is on or back however old the meeting on the other pole is", () => {
    expect(wayTo(pole(0, "2026-12-21"), pole(1, "2026-12-01"))).toBe("on");
  });

  it("is newer or older between two meetings on one pole", () => {
    expect(wayTo(pole(0, "2026-12-14"), pole(0, "2026-12-21"))).toBe("newer");
    expect(wayTo(pole(0, "2026-12-21"), pole(0, "2025-12-22"))).toBe("older");
  });

  it("is in to a pole from its street, and out again", () => {
    expect(wayTo(street(), pole(0))).toBe("in");
    expect(wayTo(pole(2), street())).toBe("out");
    expect(wayTo(HOME, street())).toBe("in");
    expect(wayTo(HOME, pole(1))).toBe("in");
    expect(wayTo(pole(1), HOME)).toBe("out");
  });

  it("is no way at all to another state, or to the same place", () => {
    expect(wayTo(pole(0), pole(2, "2026-12-21", "PA"))).toBeNull();
    expect(wayTo(street(), street("PA"))).toBeNull();
    expect(wayTo(pole(1), pole(1))).toBeNull();
    expect(wayTo(pole(1), { state: "CO", stands: 1 })).toBeNull();
    expect(wayTo(HOME, HOME)).toBeNull();
  });
});
