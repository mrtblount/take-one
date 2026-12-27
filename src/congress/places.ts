// The 50 states, the District of Columbia and the five territories that send somebody to Congress.
const NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware",
  FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky",
  LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
  NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  DC: "District of Columbia", PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands",
};
const TAKES_THE = ["DC", "VI", "MP"];
const NOT_STATES = ["DC", "PR", "GU", "VI", "AS", "MP"];

/** Somewhere that has a seat in Congress. */
export type Place = {
  /** "CO" */
  code: string;
  name: string;
  /** Its name inside a sentence: "Colorado", "the District of Columbia". */
  said: string;
  /** False for D.C. and the territories, whose one member of the House cannot vote when it passes a bill. */
  isState: boolean;
};

/** A place by its two letters, however they are typed. Null when nobody there has a seat. */
export function placeOf(code: string | undefined): Place | null {
  const wanted = (code ?? "").toUpperCase();
  const name = /^[A-Z]{2}$/.test(wanted) ? NAMES[wanted] : undefined;
  return name ? { code: wanted, name, said: TAKES_THE.includes(wanted) ? `the ${name}` : name, isState: !NOT_STATES.includes(wanted) } : null;
}

/** Every place by name: the states, and then the rest. */
export const PLACES: Place[] = Object.keys(NAMES)
  .map((code) => placeOf(code) as Place)
  .sort((a, b) => Number(b.isState) - Number(a.isState) || a.name.localeCompare(b.name));

/** The address of a state's pole, on one day when that is given. */
export const poleOf = ({ code }: Pick<Place, "code">, day?: string) => `/congress/${code.toLowerCase()}${day ? `/${day}` : ""}`;
export const sheetOfVotes = ({ code }: Pick<Place, "code">) => `${poleOf({ code })}/votes`;
export const tabOf = ({ code }: Pick<Place, "code">, key: string, who: string) => `${poleOf({ code })}/${key}/${who}`;
