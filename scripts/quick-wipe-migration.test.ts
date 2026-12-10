import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Quick Wipe (issue #18) must leave no row referencing her in any
 * User-owned table. The server side enumerates those tables in exactly one
 * place — `private.delete_user_data` in
 * supabase/migrations/20261216000000_quick_wipe.sql — so this test derives
 * the table list from every migration and fails until each one is named
 * there. A future table (for example pilot events, #20) cannot quietly
 * escape deletion.
 */
describe("Quick Wipe server deletion (issue #18)", () => {
  it("enumerates every User-owned table, with a named #20 extension point", () => {
    const migrationsDir = join(process.cwd(), "supabase", "migrations");
    const files = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const created = new Set<string>();
    for (const file of files) {
      const sql = readFileSync(join(migrationsDir, file), "utf8");
      for (const match of sql.matchAll(/create table\s+(public|private)\.(\w+)/gi)) {
        const schema = match[1];
        const table = match[2];
        if (schema && table) created.add(`${schema.toLowerCase()}.${table.toLowerCase()}`);
      }
    }
    const wipeSql = readFileSync(join(migrationsDir, "20261216000000_quick_wipe.sql"), "utf8");
    for (const table of created) {
      expect(wipeSql.toLowerCase(), `${table} missing from Quick Wipe deletion`).toContain(`'${table}'`);
    }
    // Pilot events (#20) land after this ticket; the enumeration already
    // names their table (guarded by to_regclass) as the extension point.
    expect(wipeSql).toContain("#20");
    expect(wipeSql).toContain("public.events");
  });

  it("deletes staff_audit rows referencing her by target or staff (#61)", () => {
    const wipeSql = readFileSync(
      join(process.cwd(), "supabase", "migrations", "20261216000000_quick_wipe.sql"),
      "utf8",
    );
    expect(wipeSql).toMatch(/delete from public\.staff_audit\s+where target_user_id = p_user_id or staff_user_id = p_user_id/);
  });
});
