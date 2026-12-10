import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Quick Wipe (issue #18) must leave no row referencing her in any
 * User-owned table. The server side enumerates those tables in exactly one
 * place — `private.delete_user_data`, as the latest migration that defines
 * it has it — so this test derives the table list from every migration and
 * fails until each table that still exists is named there. A future table
 * (for example pilot events, #20) cannot quietly escape deletion.
 */
const migrationsDir = join(process.cwd(), "supabase", "migrations");
const migrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(migrationsDir, name), "utf8"));
const latestWipeSql = migrations.findLast((sql) => /function private\.delete_user_data\(/i.test(sql)) ?? "";

describe("Quick Wipe server deletion (issue #18)", () => {
  it("enumerates every User-owned table, with a named #20 extension point", () => {
    const tables = new Set<string>();
    for (const sql of migrations) {
      for (const match of sql.matchAll(/(create|drop) table\s+(public|private)\.(\w+)/gi)) {
        const [, verb, schema, table] = match;
        if (!verb || !schema || !table) continue;
        const name = `${schema.toLowerCase()}.${table.toLowerCase()}`;
        if (verb.toLowerCase() === "create") tables.add(name);
        else tables.delete(name);
      }
    }
    const wipeSql = latestWipeSql;
    for (const table of tables) {
      expect(wipeSql.toLowerCase(), `${table} missing from Quick Wipe deletion`).toContain(`'${table}'`);
    }
    // Pilot events (#20) land after this ticket; the enumeration already
    // names their table (guarded by to_regclass) as the extension point.
    expect(wipeSql).toContain("#20");
    expect(wipeSql).toContain("public.events");
  });

  it("deletes staff_audit rows referencing her by target or staff (#61)", () => {
    expect(latestWipeSql).toMatch(/delete from public\.staff_audit\s+where target_user_id = p_user_id or staff_user_id = p_user_id/);
  });
});
