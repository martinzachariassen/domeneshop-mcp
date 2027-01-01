import { DomeneshopApiError } from "../domeneshop/index.js";

/**
 * Runs a write that replaces or deletes `previous`, and adds those values to
 * the error when the API may have applied the change without confirming it. The
 * caller cannot read them afterwards: by then they may be gone.
 */
export async function keepingOldValues<T>(previous: object, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (wasRefused(error)) {
      throw error;
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${reason} The change may have been applied anyway, so read the current values before trying again. ` +
        `Values before the change: ${JSON.stringify(previous)}`,
      { cause: error },
    );
  }
}

function wasRefused(error: unknown): boolean {
  return error instanceof DomeneshopApiError && error.statusCode < 500;
}
