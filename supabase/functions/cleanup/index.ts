// Deletes the stored files of closed sessions. Called every minute by Supabase Cron
// with the secret key named `cleanup`; see supabase/setup/schedule.sql.
//
// Logs carry session IDs and error text only: never file names, headers or keys.
import { withSupabase } from "npm:@supabase/server@1.10.0";

const BUCKET = "drops";
const PAGE = 100;

// The CLI provides a single unnamed secret key, which counts as `default`. Set
// CLEANUP_KEY_NAME=default in supabase/functions/.env for local runs only.
const keyName = Deno.env.get("CLEANUP_KEY_NAME") ?? "cleanup";

export default {
  fetch: withSupabase({ auth: `secret:${keyName}` }, async (_req, ctx) => {
    const db = ctx.supabaseAdmin;
    const result = { sessions: 0, files: 0, rows: 0, users: 0, failures: 0 };

    const fail = (step: string, id: string | null, error: unknown) => {
      result.failures++;
      const message = error instanceof Error
        ? error.message
        : (error as { message?: string })?.message ?? String(error);
      console.error(JSON.stringify({ event: "cleanup_failed", step, id, message }));
    };

    const { data: sessions, error } = await db.rpc("cleanup_claim_sessions");
    if (error) {
      fail("claim", null, error);
      return Response.json(result, { status: 500 });
    }

    for (const id of (sessions ?? []) as string[]) {
      result.sessions++;
      try {
        // Go through the Storage API: deleting rows with SQL would orphan the files.
        // A session holds at most 20 files, so one page is enough; a leftover is
        // picked up by the next run.
        const listed = await db.storage.from(BUCKET).list(id, { limit: PAGE });
        if (listed.error) throw listed.error;
        const paths = listed.data.map((file: { name: string }) => `${id}/${file.name}`);
        if (paths.length) {
          const removed = await db.storage.from(BUCKET).remove(paths);
          if (removed.error) throw removed.error;
          result.files += removed.data.length;
        }
        const row = await db.rpc("cleanup_delete_session", { p_session_id: id });
        if (row.error) throw row.error;
        if (row.data) result.rows++;
      } catch (error) {
        // The row stays, so the next run tries again.
        fail("session", id, error);
      }
    }

    const { data: users, error: usersError } = await db.rpc("cleanup_stale_users");
    if (usersError) fail("list_users", null, usersError);
    for (const id of (users ?? []) as string[]) {
      const { error } = await db.auth.admin.deleteUser(id);
      if (error) fail("user", id, error);
      else result.users++;
    }

    return Response.json(result, { status: result.failures ? 500 : 200 });
  }),
};
