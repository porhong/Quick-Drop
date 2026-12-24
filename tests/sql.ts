import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Runs a query as the database owner on the local stack. */
export function localSql(query: string): string {
  return execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_Quick-Drop", "psql", "-U", "postgres", "-qtA", "-v", "ON_ERROR_STOP=1"],
    { input: query, encoding: "utf8" },
  ).trim();
}

/** The same on the linked project, through the CLI's own login. Prints values as psql does. */
export function remoteSql(query: string): string {
  const folder = mkdtempSync(join(tmpdir(), "quick-drop-"));
  const file = join(folder, "query.sql");
  writeFileSync(file, query);
  try {
    const output = execFileSync(
      "supabase",
      ["db", "query", "--linked", "--agent", "yes", "-o", "json", "--file", `"${file}"`],
      { encoding: "utf8", shell: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    const { rows } = JSON.parse(output.slice(output.indexOf("{"))) as { rows: Record<string, unknown>[] | null };
    const print = (value: unknown) =>
      value === null ? "" : typeof value === "boolean" ? (value ? "t" : "f")
        : typeof value === "object" ? JSON.stringify(value) : String(value);
    return (rows ?? []).map((row) => Object.values(row).map(print).join("|")).join("\n");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Stops a run whose linked project is not the one the app is built for. */
export function assertLinkedTo(url: string) {
  const ref = readFileSync("supabase/.temp/project-ref", "utf8").trim();
  if (new URL(url).hostname !== `${ref}.supabase.co`) throw new Error("the linked project is not the app's project");
}
