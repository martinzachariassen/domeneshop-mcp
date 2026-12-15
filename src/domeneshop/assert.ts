/** A 2xx with a `null` body carries no more than an empty one. */
export function assertDefined<T>(value: T | null | undefined, message: string): T {
  if (value === undefined || value === null) {
    throw new Error(message);
  }
  return value;
}
