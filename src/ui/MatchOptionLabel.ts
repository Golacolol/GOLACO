/** Display the single-word menu choices without changing their saved values. */
export function matchOptionLabel(value: string): string {
  return value.slice(0,1).toUpperCase() + value.slice(1).toLowerCase();
}
