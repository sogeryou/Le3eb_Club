/** How a companion prices a service: per hour or per match. An order's quantity counts this unit. */
export const serviceUnits = ['hour', 'match'] as const;
export type ServiceUnit = typeof serviceUnits[number];

// Labels found in data saved before the unit was a fixed choice.
// A Map, so that names every object inherits (constructor, __proto__, toString) are not units.
const known = new Map<string, ServiceUnit>([
  ['hour', 'hour'], ['hours', 'hour'], ['hr', 'hour'], ['h', 'hour'], ['小时', 'hour'],
  ['match', 'match'], ['matches', 'match'], ['game', 'match'], ['games', 'match'], ['局', 'match'], ['场', 'match'],
]);

/** The unit a stored or submitted label stands for, or null when it is not a known unit. */
export function parseServiceUnit(value: unknown): ServiceUnit | null {
  return typeof value === 'string' ? known.get(value.trim().toLowerCase()) ?? null : null;
}

/** Read side: data without a recognisable unit is priced per hour. */
export function normalizeServiceUnit(value: unknown): ServiceUnit {
  return parseServiceUnit(value) ?? 'hour';
}
