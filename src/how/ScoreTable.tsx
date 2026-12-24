import type { Score } from "../data/types";

type Row = Score["rows"][number];
type Measure = {
  name: string;
  of?: (row: Row) => number;
  value: (row: Row) => number;
};

const MEASURES: Measure[] = [
  { name: "Meetings", value: (row) => row.meetings },
  {
    name: "Decisions found",
    value: (row) => row.found,
    of: (row) => row.decisions,
  },
  {
    name: "Member votes right",
    value: (row) => row.right,
    of: (row) => row.votes,
  },
  { name: "Member votes wrong", value: (row) => row.wrong },
  { name: "Tabs left blank", value: (row) => row.blank },
  { name: "Votes in decisions not found", value: (row) => row.missed },
];

const number = new Intl.NumberFormat("en-US");
const total = (rows: Row[], pick: (row: Row) => number) =>
  rows.reduce((sum, row) => sum + pick(row), 0);

/** The result per city and in all, whichever way it falls, with the number behind every number. */
export function ScoreTable({ rows }: Pick<Score, "rows">) {
  const cell = (value: number, of?: number) => (
    <>
      {number.format(value)}
      {of !== undefined && <small>of {number.format(of)}</small>}
    </>
  );
  return (
    <table className="score">
      <thead>
        <tr>
          <td />
          {rows.map(({ city }) => (
            <th key={city} scope="col">
              {city}
            </th>
          ))}
          <th scope="col">All</th>
        </tr>
      </thead>
      <tbody>
        {MEASURES.map(({ name, value, of }) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            {rows.map((row) => (
              <td key={row.city}>{cell(value(row), of?.(row))}</td>
            ))}
            <td>{cell(total(rows, value), of && total(rows, of))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
