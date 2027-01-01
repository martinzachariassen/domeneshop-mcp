/**
 * The API stores text as UTF-8 but returns it encoded twice, so `å` arrives
 * as `Ã¥`. Writing that back would damage the stored value, a bit more each
 * time. Text that is not encoded twice is returned unchanged, so this stays
 * safe if the API is fixed.
 */
export function decodeTwiceEncoded(text: string): string {
  const bytes = Buffer.from(text, "latin1");
  if (bytes.toString("latin1") !== text) {
    return text;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return text;
  }
}
