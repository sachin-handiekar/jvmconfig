import { describe, expect, it } from "vitest";
import hotspotFlags from "@/data/hotspot-flags.json";
import { GUIDES, type Block } from "./guides";
import { importFlags, type FlagTable } from "./import";
import { availableCollector, decodeState, encodeState, getWarnings, isValidValue } from "./jvm";

const verdict = (arg: string, JDKVersion: string) =>
  importFlags(arg, { JDKVersion }, hotspotFlags as FlagTable).args[0]?.verdict;
const text = (block: Block): string[] => {
  if (typeof block === "string") return [block];
  if ("list" in block) return block.list;
  if ("table" in block) return block.table.rows.flat();
  if ("flags" in block) return block.flags.rows.map((r) => r[2]);
  return [];
};

describe.each(GUIDES)("guide $slug", (guide) => {
  const blocks = guide.sections.flatMap((s) => s.blocks);

  it("says what the JVM does with each flag, and suggests ones that work", () => {
    for (const block of blocks) {
      if (typeof block === "string" || !("flags" in block)) continue;
      const { JDKVersion, rows } = block.flags;
      for (const [flag, claimed, advice] of rows) {
        expect(verdict(flag, JDKVersion), `${flag} on ${JDKVersion}`).toBe(claimed);
        for (const [, suggested] of advice.matchAll(/`(-X[^`]+)`/g)) {
          if (suggested === "-Xlog") continue;
          expect(verdict(suggested, JDKVersion), suggested).toBe("ok");
        }
      }
    }
  });

  it("has examples the configurator reproduces", () => {
    for (const block of blocks) {
      if (typeof block === "string" || !("example" in block)) continue;
      const { state } = block.example;
      for (const [k, v] of Object.entries(state)) expect(isValidValue(k, v), k).toBe(true);
      expect(availableCollector(state)).toBeDefined();
      expect(getWarnings(state)).toEqual([]);
      expect(state).toMatchObject(decodeState(encodeState(state))!);
    }
  });

  it("links only to pages that exist", () => {
    const paths = ["/", ...GUIDES.map((g) => `/guides/${g.slug}`)];
    for (const [, path] of blocks
      .flatMap(text)
      .join("\n")
      .matchAll(/\]\(([^)]+)\)/g)) {
      expect(paths).toContain(path);
    }
  });

  it("fits in a search result", () => {
    expect(guide.description.length).toBeLessThanOrEqual(160);
  });
});
