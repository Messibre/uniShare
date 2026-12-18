import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";

// CI and Vercel install only what package.json declares. A package that is
// imported but undeclared still works locally if it lingers in node_modules,
// then breaks every clean install. This test catches that before a push.
const ROOTS = ["app", "lib", "components", "tests", "prisma"];
const ROOT_FILES = ["proxy.ts", "next.config.ts", "vitest.config.ts", "prisma.config.ts"];
const SOURCE = /\.(ts|tsx|mts|js|mjs)$/;
const SKIP_DIRS = new Set(["node_modules", "generated", ".next"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(full);
    return SOURCE.test(entry.name) ? [full] : [];
  });
}

function packageName(specifier: string) {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

describe("declared dependencies", () => {
  it("declares every package the code imports", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const declared = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
    ]);
    const builtins = new Set(builtinModules);
    const files = [
      ...ROOTS.flatMap((root) => sourceFiles(root)),
      ...ROOT_FILES.filter((f) => {
        try {
          readFileSync(f);
          return true;
        } catch {
          return false;
        }
      }),
    ];
    const importPattern = /(?:from\s+|import\s*\(\s*|require\(\s*|vi\.mock\(\s*|^import\s+)["']([^"'.][^"']*)["']/gm;

    const missing = new Set<string>();
    for (const file of files) {
      for (const [, specifier] of readFileSync(file, "utf8").matchAll(importPattern)) {
        if (specifier.startsWith("@/") || specifier.startsWith("node:")) continue;
        const name = packageName(specifier);
        if (builtins.has(name) || declared.has(name)) continue;
        missing.add(`${name} (${file})`);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
