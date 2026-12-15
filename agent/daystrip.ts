/**
 * Which of the strip's slots a phone shows. A phone has room for 24 of the 48: every harvest in the day comes first, so the
 * orange bars shown on a desktop are never dropped, then the newest checks fill the rest. While the day is still filling
 * (fewer than 24 checks) it is the first 24 slots.
 */
export function phoneSlots(harvest: boolean[], show = 24): Set<number> {
  if (harvest.length < show) return new Set(Array.from({ length: show }, (_, i) => i));
  const keep = new Set<number>();
  for (let i = harvest.length - 1; i >= 0 && keep.size < show; i--) if (harvest[i]) keep.add(i);
  for (let i = harvest.length - 1; i >= 0 && keep.size < show; i--) keep.add(i);
  return keep;
}
