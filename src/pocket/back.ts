// Putting tabs back. A tab that leaves the pocket is whole again on its flyer.

/** Which of one flyer's tabs this visitor has torn. */
export const tornFrom = (tabs: string[], torn: ReadonlySet<string>) =>
  tabs.filter((id) => torn.has(id));

/** What is left in a pocket when some of it has been put back. */
export const without = <T extends { id: string }>(pocket: T[], ids: string[]) =>
  pocket.filter(({ id }) => !ids.includes(id));
