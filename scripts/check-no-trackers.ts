// Fails if a tracker (ADR-0005) is in the production dependency tree or the
// built app. Run after `pnpm build`: node scripts/check-no-trackers.ts [distDir]
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { findTrackers, type BundleFile } from "../src/privacy/trackers.ts";

interface PnpmListNode {
  dependencies?: Record<string, PnpmListNode>;
}

function collectPackageNames(node: PnpmListNode, into: Set<string>): Set<string> {
  for (const [name, child] of Object.entries(node.dependencies ?? {})) {
    if (!into.has(name)) {
      into.add(name);
      collectPackageNames(child, into);
    }
  }
  return into;
}

function productionPackages(): string[] {
  const output = execFileSync("pnpm", ["ls", "--prod", "--depth", "Infinity", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  const roots = JSON.parse(output) as PnpmListNode[];
  const names = new Set<string>();
  for (const root of roots) collectPackageNames(root, names);
  return [...names];
}

const TEXT_FILE = /\.(html|js|mjs|css|json|webmanifest|txt|svg)$/;

function bundleFiles(distDir: string): BundleFile[] {
  return readdirSync(distDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && TEXT_FILE.test(entry.name))
    .map((entry) => {
      const path = join(entry.parentPath, entry.name);
      return { path: relative(distDir, path), text: readFileSync(path, "utf8") };
    });
}

const distDir = process.argv[2] ?? "dist";
const packages = productionPackages();
const files = bundleFiles(distDir);
const findings = findTrackers({ packages, bundleFiles: files });

if (findings.length > 0) {
  console.error("Tracker found (ADR-0005 forbids analytics, ads and attribution SDKs):");
  for (const finding of findings) console.error(`  - ${finding}`);
  process.exit(1);
}
console.log(`No trackers in ${packages.length} production packages or ${files.length} built files.`);
