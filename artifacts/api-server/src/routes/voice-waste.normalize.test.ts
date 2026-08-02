import { describe, expect, it } from "vitest";
import { normalizeEntries } from "./voice-waste";

const base = {
  spokenItem: "chicken breast",
  wasteType: "inventory",
  qty: 2,
  spokenUnit: "pounds",
  reasonCode: "SPOILED",
  notes: null,
};

describe("normalizeEntries (untrusted model output)", () => {
  it("passes through a valid entry", () => {
    const { entries, warnings } = normalizeEntries([base]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual(base);
    expect(warnings).toHaveLength(0);
  });

  it("drops entries with empty item names", () => {
    const { entries, warnings } = normalizeEntries([{ ...base, spokenItem: "   " }]);
    expect(entries).toHaveLength(0);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it("nulls zero and negative quantities with a warning", () => {
    const { entries, warnings } = normalizeEntries([
      { ...base, qty: 0 },
      { ...base, spokenItem: "buns", qty: -3 },
    ]);
    expect(entries.map((e) => e.qty)).toEqual([null, null]);
    expect(warnings).toHaveLength(2);
  });

  it("nulls invalid enum values instead of inventing", () => {
    const { entries } = normalizeEntries([
      { ...base, reasonCode: "MELTED", wasteType: "beverage" },
    ]);
    expect(entries[0].reasonCode).toBeNull();
    expect(entries[0].wasteType).toBeNull();
  });

  it("removes duplicate entries", () => {
    const { entries, warnings } = normalizeEntries([base, { ...base }]);
    expect(entries).toHaveLength(1);
    expect(warnings.some((w) => w.includes("duplicate"))).toBe(true);
  });

  it("caps at 10 entries", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ ...base, spokenItem: `item ${i}` }));
    const { entries, warnings } = normalizeEntries(many);
    expect(entries).toHaveLength(10);
    expect(warnings.some((w) => w.includes("first 10"))).toBe(true);
  });

  it("truncates oversized text fields", () => {
    const { entries } = normalizeEntries([
      { ...base, notes: "x".repeat(1000), spokenItem: "y".repeat(1000) },
    ]);
    expect(entries[0].notes!.length).toBeLessThanOrEqual(300);
    expect(entries[0].spokenItem.length).toBeLessThanOrEqual(300);
  });

  it("drops malformed shapes without throwing", () => {
    const { entries, warnings } = normalizeEntries([null, 42, "hello", { qty: 3 }]);
    expect(entries).toHaveLength(0);
    expect(warnings).toHaveLength(4);
  });
});
