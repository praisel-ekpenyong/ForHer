import { describe, expect, it } from "vitest";
import { byDistanceFrom, helpfulFirst } from "./ordering.ts";

describe("helpfulFirst", () => {
  const techniques = [{ id: "heat" }, { id: "positions" }, { id: "breathing" }, { id: "movement" }];

  it("puts the techniques she marked helpful first, otherwise keeping the usual order", () => {
    const ordered = helpfulFirst(techniques, new Set(["movement", "positions"]));

    expect(ordered.map((t) => t.id)).toEqual(["positions", "movement", "heat", "breathing"]);
  });

  it("keeps the usual order when she has marked nothing", () => {
    expect(helpfulFirst(techniques, new Set()).map((t) => t.id)).toEqual([
      "heat",
      "positions",
      "breathing",
      "movement",
    ]);
  });
});

describe("byDistanceFrom", () => {
  // Rough Abuja district centres.
  const hospitals = [
    { id: "garki", latitude: 9.0347, longitude: 7.4895 },
    { id: "asokoro", latitude: 9.0409, longitude: 7.5244 },
    { id: "gwarinpa", latitude: 9.1093, longitude: 7.4086 },
    { id: "kubwa", latitude: 9.1534, longitude: 7.3221 },
  ];

  it("lists the nearest hospital first when she is in Kubwa", () => {
    const kubwa = { latitude: 9.155, longitude: 7.325 };

    expect(byDistanceFrom(hospitals, kubwa).map((h) => h.id)).toEqual(["kubwa", "gwarinpa", "garki", "asokoro"]);
  });

  it("lists the nearest hospital first when she is in Asokoro", () => {
    const asokoro = { latitude: 9.043, longitude: 7.53 };

    expect(byDistanceFrom(hospitals, asokoro).map((h) => h.id)).toEqual(["asokoro", "garki", "gwarinpa", "kubwa"]);
  });

  it("keeps the usual order when her location is unknown", () => {
    expect(byDistanceFrom(hospitals, null).map((h) => h.id)).toEqual(["garki", "asokoro", "gwarinpa", "kubwa"]);
  });
});
