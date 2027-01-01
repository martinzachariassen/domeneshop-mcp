import { describe, expect, it } from "vitest";
import { decodeTwiceEncoded } from "#domeneshop/text.js";

function encodeTwice(text: string): string {
  return Buffer.from(text, "utf8").toString("latin1");
}

describe("decodeTwiceEncoded", () => {
  it.each(["blåbær", "ÆØÅ", "10 €", "日本", "👋", "plain ASCII", ""])("restores %j", (text) => {
    expect(decodeTwiceEncoded(encodeTwice(text))).toBe(text);
  });

  it.each(["blåbær", "ÆØÅ", "10 €", "日本", "👋"])("leaves correct text %j alone", (text) => {
    expect(decodeTwiceEncoded(text)).toBe(text);
  });
});
