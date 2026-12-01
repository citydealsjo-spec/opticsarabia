import { describe, it, expect } from "vitest"
import {
  parseRecentEntries,
  pushRecentEntry,
  entryFromProduct,
  RECENT_LIMIT,
  type RecentEntry,
} from "@/lib/recently-viewed"

function entry(id: string, at: number, overrides: Partial<RecentEntry> = {}): RecentEntry {
  return { id, name: `Product ${id}`, price: 10, at, ...overrides }
}

describe("parseRecentEntries", () => {
  it("parses valid entries newest-first", () => {
    const parsed = parseRecentEntries([
      { id: "a", name: "A", price: 5, at: 100 },
      { id: "b", name: "B", price: 7, at: 300 },
      { id: "c", name: "C", price: 9, at: 200 },
    ])
    expect(parsed.map((e) => e.id)).toEqual(["b", "c", "a"])
  })
  it("drops junk and keeps the newest duplicate per product", () => {
    const parsed = parseRecentEntries([
      "junk",
      null,
      { id: "a", name: "A", price: 5, at: 100 },
      { id: "a", name: "A", price: 5, at: 400 },
      { id: "bad", price: 5, at: 100 },
      { id: "negative", name: "N", price: -1, at: 100 },
      { id: "noat", name: "N", price: 5 },
    ])
    expect(parsed).toHaveLength(1)
    expect(parsed[0].id).toBe("a")
    expect(parsed[0].at).toBe(400)
  })
  it("caps the list at the limit", () => {
    const many = Array.from({ length: RECENT_LIMIT + 5 }, (_, i) =>
      entry(`p${i}`, i, { name: `P${i}` }),
    )
    expect(parseRecentEntries(many)).toHaveLength(RECENT_LIMIT)
    expect(parseRecentEntries(many)[0].id).toBe(`p${RECENT_LIMIT + 4}`) // newest kept
  })
  it("handles non-array payloads", () => {
    expect(parseRecentEntries(undefined)).toEqual([])
    expect(parseRecentEntries("nope")).toEqual([])
    expect(parseRecentEntries({})).toEqual([])
  })
})

describe("pushRecentEntry", () => {
  it("prepends and de-duplicates by product id", () => {
    const next = pushRecentEntry(
      [entry("a", 100), entry("b", 200)],
      entry("a", 300, { name: "A again" }),
    )
    expect(next.map((e) => e.id)).toEqual(["a", "b"])
    expect(next[0].at).toBe(300)
  })
  it("caps the stored list", () => {
    let list: RecentEntry[] = Array.from({ length: RECENT_LIMIT }, (_, i) =>
      entry(`p${i}`, i, { name: `P${i}` }),
    )
    list = pushRecentEntry(list, entry("new", 999, { name: "New" }))
    expect(list).toHaveLength(RECENT_LIMIT)
    expect(list[0].id).toBe("new")
    expect(list.some((e) => e.id === "p0")).toBe(false) // oldest dropped
  })
})

describe("entryFromProduct", () => {
  it("maps a searchable product into a tiny entry", () => {
    const now = 1234
    expect(
      entryFromProduct(
        {
          id: "p1",
          nameAr: "نظارة",
          nameEn: "Frame",
          price: 12.5,
          imageUrl: "https://example.com/x.jpg",
        },
        now,
      ),
    ).toEqual({
      id: "p1",
      name: "نظارة",
      nameEn: "Frame",
      price: 12.5,
      imageUrl: "https://example.com/x.jpg",
      at: now,
    })
  })
})
