/** "1 wallet", "2 wallets": the count with the right form of the word. */
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
