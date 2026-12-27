/** The most tabs that fit side by side on a phone, and on a wider sheet, and still take a thumb. */
const PER_ROW = { narrow: 8, wide: 15 };
/** From here on there are so many that they are cut narrower, or the flyer would be all tabs. */
export const MANY = 31;
const PER_ROW_OF_MANY = { narrow: 9, wide: 17 };

const columns = (tabs: number, most: number) =>
  Math.ceil(tabs / Math.ceil(tabs / most));

/** How many tabs there are side by side, on a phone and on a wider sheet. */
export const across = (tabs: number) => {
  const most = tabs < MANY ? PER_ROW : PER_ROW_OF_MANY;
  return { narrow: columns(tabs, most.narrow), wide: columns(tabs, most.wide) };
};
