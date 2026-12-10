import { afterEach, describe, expect, it, vi } from "vitest";
import { locationPermission, positionIfAllowed } from "./location.ts";

interface FakeNavigator {
  geolocation?: {
    getCurrentPosition: (success: (position: { coords: { latitude: number; longitude: number } }) => void) => void;
  } | undefined;
  permissions?: { query: (descriptor: { name: string }) => Promise<{ state: string }> } | undefined;
}

const kubwa = { latitude: 9.155, longitude: 7.325 };

/** Stubs `navigator`; returns a counter of how often the position was read. */
function fakeNavigator(overrides: FakeNavigator): { count: number } {
  const reads = { count: 0 };
  const navigator: FakeNavigator = {
    geolocation: {
      getCurrentPosition: (success) => {
        reads.count += 1;
        success({ coords: kubwa });
      },
    },
    ...overrides,
  };
  // Reflect, so this stub never reads her location itself.
  if ("geolocation" in overrides && overrides.geolocation === undefined) Reflect.deleteProperty(navigator, "geolocation");
  if ("permissions" in overrides && overrides.permissions === undefined) Reflect.deleteProperty(navigator, "permissions");
  vi.stubGlobal("navigator", navigator);
  return reads;
}

function permissions(state: string) {
  return { query: () => Promise.resolve({ state }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("locationPermission", () => {
  it("tells Comfort Mode she granted location, so it may read a fresh position", async () => {
    fakeNavigator({ permissions: permissions("granted") });

    expect(await locationPermission()).toBe("granted");
  });

  it("tells Comfort Mode she denied location, so even the remembered place must not be used", async () => {
    fakeNavigator({ permissions: permissions("denied") });

    expect(await locationPermission()).toBe("denied");
  });

  it("reports unknown when the browser would prompt again, as Safari does after a grant lapses", async () => {
    fakeNavigator({ permissions: permissions("prompt") });

    expect(await locationPermission()).toBe("unknown");
  });

  it("reports unknown when she has no Permissions API, as on Safari before 16", async () => {
    fakeNavigator({});

    expect(await locationPermission()).toBe("unknown");
  });

  it("reports unknown when asking about her permission fails", async () => {
    fakeNavigator({
      permissions: {
        query: () => Promise.reject(new TypeError("geolocation is not supported here")),
      },
    });

    expect(await locationPermission()).toBe("unknown");
  });

  it("reports unknown when the phone has no location at all", async () => {
    fakeNavigator({ geolocation: undefined, permissions: permissions("granted") });

    expect(await locationPermission()).toBe("unknown");
  });
});

describe("positionIfAllowed", () => {
  it("reads her fresh position when she already granted location", async () => {
    const reads = fakeNavigator({ permissions: permissions("granted") });

    expect(await positionIfAllowed()).toEqual(kubwa);
    expect(reads.count).toBe(1);
  });

  it("never reads her position when she denied location", async () => {
    const reads = fakeNavigator({ permissions: permissions("denied") });

    expect(await positionIfAllowed()).toBeNull();
    expect(reads.count).toBe(0);
  });

  it("never reads her position when the browser would prompt again mid-crisis", async () => {
    const reads = fakeNavigator({ permissions: permissions("prompt") });

    expect(await positionIfAllowed()).toBeNull();
    expect(reads.count).toBe(0);
  });

  it("never reads her position when she has no Permissions API to prove she granted it", async () => {
    const reads = fakeNavigator({});

    expect(await positionIfAllowed()).toBeNull();
    expect(reads.count).toBe(0);
  });
});
