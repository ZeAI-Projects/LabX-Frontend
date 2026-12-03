const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Keep missing percentages/dates last in both directions.
export function compareCollectionValues(left, right, descending) {
  if (left == null || right == null) return left == null ? (right == null ? 0 : 1) : -1;
  const order = typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right));
  return descending ? -order : order;
}
