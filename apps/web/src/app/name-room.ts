// The room the person's name took in the header the last time this browser drew it, kept
// so the next page's first paint already holds it and the search beside it does not move
// when the name arrives (account.tsx). Two widths in CSS pixels, the wide header's and the
// one below 768, as "wide.narrow". A size and nothing else: never the name. It is the last
// person's who signed in here, so another person's first page may hold a little more or
// less room than their name takes. No React and no server code.
export const ROOM_COOKIE = "trader_name_room";
export const ROOM_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

export type Room = { wide: number; narrow: number };

// No name's room is wider than this: a number from anywhere else holds nothing.
const MOST = 400;
const px = (value: string | undefined): number | null => {
  if (value === undefined || !/^\d{1,3}$/.test(value)) return null;
  const n = Number(value);
  return n <= MOST ? n : null;
};

export function roomFrom(value: string | null | undefined): Room | null {
  const [wide, narrow, ...rest] = (value ?? "").split(".");
  const room = { wide: px(wide), narrow: px(narrow) };
  if (rest.length > 0 || room.wide === null || room.narrow === null) return null;
  return { wide: room.wide, narrow: room.narrow };
}

export const roomText = (room: Room): string =>
  `${Math.min(MOST, Math.round(room.wide))}.${Math.min(MOST, Math.round(room.narrow))}`;
