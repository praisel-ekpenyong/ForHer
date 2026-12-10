import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { PUBLIC_PATHS, router } from "./router.tsx";

interface RouteNode {
  id: string;
  fullPath: string;
  parentRoute?: RouteNode;
  children?: readonly RouteNode[] | Record<string, RouteNode>;
}

/** Every route with a path, and whether App Lock's layout is above it. */
function routesWithPaths(): { path: string; protected: boolean }[] {
  const found: { path: string; protected: boolean }[] = [];
  const visit = (route: RouteNode, underLock: boolean) => {
    const isLockLayout = route.id === "/protected" || route.id === "protected";
    const children = route.children ? Object.values(route.children) : [];
    if (children.length === 0) found.push({ path: route.fullPath, protected: underLock });
    for (const child of children) visit(child, underLock || isLockLayout);
  };
  visit(router.routeTree as unknown as RouteNode, false);
  return found;
}

describe("App Lock covers every screen except Comfort Mode and onboarding (ADR-0009)", () => {
  it("leaves only the public paths outside the lock", () => {
    const routes = routesWithPaths();
    const unprotected = routes.filter((route) => !route.protected).map((route) => route.path).sort();
    expect(unprotected).toEqual([...PUBLIC_PATHS].sort());
  });

  it("keeps Comfort Mode, the home-screen shortcut, public", () => {
    expect(PUBLIC_PATHS).toContain("/comfort");
  });

  it("protects her home, account, Support Circle, meals and Comfort Mode setup", () => {
    const protectedPaths = routesWithPaths().filter((route) => route.protected).map((route) => route.path);
    for (const path of ["/", "/account", "/circle", "/circle/add", "/meals", "/comfort/setup", "/welcome"]) {
      expect(protectedPaths).toContain(path);
    }
  });
});
