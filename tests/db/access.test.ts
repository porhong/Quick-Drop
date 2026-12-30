/**
 * `npm run test:db` uses the local stack (`supabase start`).
 * `npm run test:db:remote` uses the linked project, and needs no secret key.
 */
import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomBytes, sha256, toBase64Url, toHex } from "../../src/crypto/bytes";
import { assertLinkedTo, localSql, remoteSql } from "../sql";

const remote = import.meta.env.MODE === "remote";
const sql = remote ? remoteSql : localSql;

interface Target { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY?: string }
function target(): Target {
  if (remote) {
    const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = import.meta.env;
    assertLinkedTo(url);
    return { API_URL: url, PUBLISHABLE_KEY: key };
  }
  const local = JSON.parse(
    execFileSync("supabase", ["status", "-o", "json"], {
      encoding: "utf8", shell: process.platform === "win32", stdio: ["ignore", "pipe", "ignore"],
    }),
  ) as Target;
  if (!/127\.0\.0\.1|localhost/.test(local.API_URL)) throw new Error("local stack only");
  return local;
}
const status = target();
const options = { auth: { persistSession: false, autoRefreshToken: false } };

async function user(): Promise<SupabaseClient> {
  const client = createClient(status.API_URL, status.PUBLISHABLE_KEY, options);
  const { error } = await client.auth.signInAnonymously();
  if (error) throw error;
  return client;
}

const key = () => toBase64Url(randomBytes(1216));
const header = toBase64Url(randomBytes(100));

async function rpc(client: SupabaseClient, name: string, args: object = {}) {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data[0] : data;
}
const startSession = async (pc: SupabaseClient) =>
  (await rpc(pc, "start_session", { p_public_key: key() })).session_id as string;
async function newToken(pc: SupabaseClient, session: string) {
  const token = randomBytes(32);
  await rpc(pc, "create_join_token", { p_session_id: session, p_token_hash: toHex(await sha256(token)) });
  return toHex(token);
}
async function joinConfirmed(pc: SupabaseClient, phone: SupabaseClient, session: string) {
  const joined = await rpc(phone, "join_session", { p_token: await newToken(pc, session) });
  await rpc(phone, "submit_handshake", {
    p_member_id: joined.member_id,
    p_ciphertext: toBase64Url(randomBytes(1120)),
    p_tag: toBase64Url(randomBytes(32)),
  });
  await rpc(pc, "confirm_member", { p_member_id: joined.member_id });
  return joined.member_id as string;
}
const reserve = (phone: SupabaseClient, member: string, size = 32, id = crypto.randomUUID()) =>
  rpc(phone, "add_file", { p_member_id: member, p_file_id: id, p_size: size, p_header: header }).then(
    (path) => ({ id, path: path as string }),
  );
const put = (client: SupabaseClient, path: string, size = 32) =>
  client.storage.from("drops").upload(path, new Blob([randomBytes(size)]), {
    contentType: "application/octet-stream",
  });

/** Downloads as the app does: a one-time address, so the CDN cannot answer from its copy. */
const get = (client: SupabaseClient, path: string) =>
  client.storage.from("drops").download(path, { cacheNonce: crypto.randomUUID() });

let pc: SupabaseClient, phone: SupabaseClient, stranger: SupabaseClient, session: string;
beforeAll(async () => {
  [pc, phone, stranger] = await Promise.all([user(), user(), user()]);
});
let started = 0;
beforeEach(async () => {
  // A PC may start 10 sessions in 10 minutes, so change PC before that.
  if (started++ % 7 === 6) pc = await user();
  session = await startSession(pc);
});

describe("pairing", () => {
  it("accepts a token once", async () => {
    const token = await newToken(pc, session);
    await rpc(phone, "join_session", { p_token: token });
    await expect(rpc(stranger, "join_session", { p_token: token })).rejects.toThrow("qr_expired");
  });
  it("lets only one of two simultaneous phones in", async () => {
    const token = await newToken(pc, session);
    const results = await Promise.allSettled(
      [phone, stranger].map((client) => rpc(client, "join_session", { p_token: token })),
    );
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });
  it("rejects expired and replaced tokens", async () => {
    const replaced = await newToken(pc, session);
    const expired = await newToken(pc, session);
    await expect(rpc(phone, "join_session", { p_token: replaced })).rejects.toThrow("qr_expired");
    sql(`update join_tokens set expires_at = now() where session_id = '${session}'`);
    await expect(rpc(phone, "join_session", { p_token: expired })).rejects.toThrow("qr_expired");
  });
  it("accepts five phones, and a returning one, but not a sixth", async () => {
    const phones = await Promise.all(Array.from({ length: 5 }, user));
    for (const client of phones) await rpc(client, "join_session", { p_token: await newToken(pc, session) });
    await rpc(phones[0]!, "join_session", { p_token: await newToken(pc, session) });
    await expect(rpc(phone, "join_session", { p_token: await newToken(pc, session) })).rejects.toThrow("session_full");
  });
  it("only the PC can confirm, and only after the handshake", async () => {
    const joined = await rpc(phone, "join_session", { p_token: await newToken(pc, session) });
    const args = { p_member_id: joined.member_id };
    await expect(rpc(pc, "confirm_member", args)).rejects.toThrow("handshake_rejected");
    const handshake = { ...args, p_ciphertext: toBase64Url(randomBytes(1120)), p_tag: toBase64Url(randomBytes(32)) };
    await expect(rpc(stranger, "submit_handshake", handshake)).rejects.toThrow("handshake_rejected");
    await rpc(phone, "submit_handshake", handshake);
    await expect(rpc(phone, "submit_handshake", handshake)).rejects.toThrow("handshake_rejected");
    await expect(rpc(phone, "confirm_member", args)).rejects.toThrow("handshake_rejected");
    await expect(
      rpc(phone, "add_file", { p_member_id: joined.member_id, p_file_id: crypto.randomUUID(), p_size: 32, p_header: header }),
    ).rejects.toThrow("session_closed");
    await rpc(pc, "confirm_member", args);
  });
  it("a new session closes the PC's older one", async () => {
    const token = await newToken(pc, session);
    await startSession(pc);
    await expect(rpc(phone, "join_session", { p_token: token })).rejects.toThrow("session_closed");
  });
});

describe("reading and writing", () => {
  const count = async (client: SupabaseClient, table: string) =>
    (await client.from(table).select("id").eq(table === "sessions" ? "id" : "session_id", session)).data?.length;

  it("shows each side its own rows, and a stranger nothing", async () => {
    const member = await joinConfirmed(pc, phone, session);
    const other = await user();
    const otherMember = await joinConfirmed(pc, other, session);
    await reserve(phone, member);
    await reserve(other, otherMember);
    expect([await count(pc, "session_members"), await count(pc, "files")]).toEqual([2, 2]);
    expect([await count(phone, "session_members"), await count(phone, "files")]).toEqual([1, 1]);
    for (const table of ["sessions", "session_members", "files"]) expect(await count(stranger, table)).toBe(0);
  });
  it("blocks direct writes, token reads and the PC's user ID", async () => {
    expect((await pc.from("sessions").update({ closed_at: null }).eq("id", session)).error).not.toBeNull();
    expect((await pc.from("files").insert({ id: crypto.randomUUID() })).error).not.toBeNull();
    expect((await pc.from("session_members").delete().eq("session_id", session)).error).not.toBeNull();
    expect((await pc.from("join_tokens").select("id")).error).not.toBeNull();
    expect((await pc.from("sessions").select("pc_user_id")).error).not.toBeNull();
  });
  it("blocks visitors who are not signed in", async () => {
    const visitor = createClient(status.API_URL, status.PUBLISHABLE_KEY, options);
    expect((await visitor.from("sessions").select("id")).error).not.toBeNull();
    await expect(rpc(visitor, "start_session", { p_public_key: key() })).rejects.toThrow();
  });
  it("keeps cleanup functions away from browsers", async () => {
    for (const name of ["cleanup_claim_sessions", "cleanup_stale_users"]) {
      await expect(rpc(pc, name)).rejects.toThrow(/permission denied/);
    }
    await expect(rpc(pc, "cleanup_delete_session", { p_session_id: session })).rejects.toThrow(/permission denied/);
  });
  it("stops everything when the session ends", async () => {
    const member = await joinConfirmed(pc, phone, session);
    const pending = await reserve(phone, member);
    const file = await reserve(phone, member);
    expect((await put(phone, file.path)).error).toBeNull();
    await rpc(phone, "complete_file", { p_file_id: file.id });
    expect((await get(pc, file.path)).error).toBeNull();

    await rpc(pc, "end_session", { p_session_id: session });
    expect((await get(pc, file.path)).error).not.toBeNull();
    expect((await put(phone, pending.path)).error).not.toBeNull();
    await expect(reserve(phone, member)).rejects.toThrow("session_closed");
    expect(await count(pc, "files")).toBe(0);
    expect(await count(phone, "sessions")).toBe(0);
  });
  it("only the owner can end a session or keep it alive", async () => {
    const seen = () => sql(`select last_seen_at from sessions where id = '${session}'`);
    const before = seen();
    await rpc(stranger, "touch_session", { p_session_id: session });
    await rpc(stranger, "end_session", { p_session_id: session });
    expect(seen()).toBe(before);
    expect(await count(pc, "sessions")).toBe(1);
  });
  it.each([
    ["the PC is gone for 5 minutes", "last_seen_at = now() - interval '5 minutes'"],
    ["60 minutes have passed", "expires_at = now()"],
  ])("closes when %s, and a late heartbeat cannot reopen it", async (_, change) => {
    sql(`update sessions set ${change} where id = '${session}'`);
    await rpc(pc, "touch_session", { p_session_id: session });
    expect(await count(pc, "sessions")).toBe(0);
  });
});

describe("limits against misuse", () => {
  it("only the PC can extend its session, by 5 to 240 minutes and up to 8 hours", async () => {
    const pc = await user();
    const phone = await user();
    const session = await startSession(pc);
    await joinConfirmed(pc, phone, session);
    const end = async (client: SupabaseClient) =>
      Date.parse((await client.from("sessions").select("expires_at").eq("id", session)).data![0]!.expires_at);
    const extend = (client: SupabaseClient, minutes: number) =>
      rpc(client, "extend_session", { p_session_id: session, p_minutes: minutes });

    const before = await end(phone);
    await extend(pc, 30);
    expect(await end(phone) - before).toBe(30 * 60_000);
    await expect(extend(phone, 30)).rejects.toThrow("session_closed");
    for (const minutes of [-60, 0, 4, 241]) await expect(extend(pc, minutes)).rejects.toThrow("extend_limit");
    await extend(pc, 240);
    await extend(pc, 240);
    expect(await end(phone) - before).toBe(7 * 60 * 60_000);
    await expect(extend(pc, 5)).rejects.toThrow("extend_limit");
    await rpc(pc, "end_session", { p_session_id: session });
    await expect(extend(pc, 5)).rejects.toThrow("session_closed");
  });

  it("lets one PC start 10 sessions in 10 minutes, also under parallel requests", async () => {
    const busy = await user();
    const results = await Promise.allSettled(Array.from({ length: 14 }, () => startSession(busy)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(10);
    await expect(startSession(busy)).rejects.toThrow("too_many");
    await startSession(pc); // Others are not affected.
  });
  it("stops one phone from joining the same session without end", async () => {
    for (let i = 0; i < 30; i++) await rpc(phone, "join_session", { p_token: await newToken(pc, session) });
    await expect(rpc(phone, "join_session", { p_token: await newToken(pc, session) })).rejects.toThrow("session_full");
  });
  // Fills the shared total, which would block real users, so never on the real project.
  it.skipIf(remote)("refuses files when the project's storage is full, until sessions end", async () => {
    const full = 47_200_000;
    const hosts = await Promise.all(Array.from({ length: 4 }, user));
    const open: string[] = [];
    let accepted = 0;
    try {
      let refused = false;
      for (const host of hosts) {
        const id = await startSession(host);
        open.push(id);
        const member = await joinConfirmed(host, phone, id);
        for (let i = 0; i < 6 && !refused; i++) {
          await reserve(phone, member, full).then(() => accepted++, (error: Error) => {
            expect(error.message).toBe("storage_busy");
            refused = true;
          });
        }
      }
      expect(refused).toBe(true);
      expect(accepted * full).toBeLessThanOrEqual(900_000_000);
      await rpc(hosts[0]!, "end_session", { p_session_id: open[0] });
      await reserve(phone, await joinConfirmed(pc, phone, session), full);
    } finally {
      for (const [i, id] of open.entries()) await rpc(hosts[i]!, "end_session", { p_session_id: id });
    }
  });
});

describe("files", () => {
  let member: string;
  beforeEach(async () => {
    member = await joinConfirmed(pc, phone, session);
  });

  it("accepts uploads only at the reserved path, from the phone that reserved it", async () => {
    const file = await reserve(phone, member);
    expect((await put(phone, `${session}/${crypto.randomUUID()}`)).error).not.toBeNull();
    expect((await put(stranger, file.path)).error).not.toBeNull();
    expect((await put(pc, file.path)).error).not.toBeNull();
    expect((await put(phone, file.path)).error).toBeNull();
  });
  it("lets only the PC download, and only ready files", async () => {
    const file = await reserve(phone, member);
    await put(phone, file.path);
    const blocked = async (client: SupabaseClient) =>
      (await get(client, file.path)).error !== null;
    expect(await blocked(pc)).toBe(true);
    await rpc(phone, "complete_file", { p_file_id: file.id });
    expect(await blocked(pc)).toBe(false);
    expect(await blocked(phone)).toBe(true);
    expect(await blocked(stranger)).toBe(true);
  });
  it("needs the whole upload before a file is ready", async () => {
    const file = await reserve(phone, member, 64);
    await expect(rpc(phone, "complete_file", { p_file_id: file.id })).rejects.toThrow("upload_missing");
    await put(phone, file.path, 32);
    await expect(rpc(phone, "complete_file", { p_file_id: file.id })).rejects.toThrow("upload_missing");
  });
  it("stops at 20 files, and a repeated request does not count twice", async () => {
    const first = await reserve(phone, member);
    expect((await reserve(phone, member, 32, first.id)).path).toBe(first.path);
    for (let i = 1; i < 20; i++) await reserve(phone, member);
    await expect(reserve(phone, member)).rejects.toThrow("session_limit");
    await rpc(phone, "cancel_file", { p_file_id: first.id });
    await reserve(phone, member);
  });
  it("stops at 300 MB in total and 45 MB each, also under parallel requests", async () => {
    await expect(reserve(phone, member, 47_200_001)).rejects.toThrow("session_limit");
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => reserve(phone, member, 47_186_112)));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(6);
  });
  it("a phone can delete its own sent file, and nobody else can", async () => {
    const pc = await user();
    const [phone, other] = [await user(), await user()];
    const session = await startSession(pc);
    const member = await joinConfirmed(pc, phone, session);
    await joinConfirmed(pc, other, session);
    const { id, path } = await reserve(phone, member);
    expect((await put(phone, path)).error).toBeNull();
    await rpc(phone, "complete_file", { p_file_id: id });
    const remove = (client: SupabaseClient) => rpc(client, "remove_file", { p_file_id: id });
    const ready = async () => (await pc.from("files").select("id").eq("status", "ready")).data!.length;

    for (const client of [pc, other]) {
      expect(await remove(client)).toBeNull();
      await client.storage.from("drops").remove([path]);
    }
    // Not even the owner can delete the object of a file that is still shared.
    await phone.storage.from("drops").remove([path]);
    expect(await ready()).toBe(1);
    expect((await get(pc, path)).error).toBeNull();

    expect(await remove(phone)).toBe(path);
    expect(await ready()).toBe(0);
    expect((await get(pc, path)).error).not.toBeNull();
    await expect(rpc(phone, "complete_file", { p_file_id: id })).rejects.toThrow("upload_missing");
    await other.storage.from("drops").remove([path]);
    expect(await remove(phone)).toBe(path);

    expect((await phone.storage.from("drops").remove([path])).data).toHaveLength(1);
    expect(await remove(phone)).toBeNull();
    expect((await phone.from("files").select("id").eq("id", id)).data).toEqual([]);
  });

  it("cancelling an uploaded file does not free its place", async () => {
    const file = await reserve(phone, member);
    await put(phone, file.path);
    await rpc(phone, "cancel_file", { p_file_id: file.id });
    expect(sql(`select count(*) from files where id = '${file.id}'`)).toBe("1");
  });
});

describe("cleanup", () => {
  /** On the real project the database makes the call, so the key never leaves Vault. */
  async function run(): Promise<{ status: number }> {
    if (!remote) {
      return fetch(`${status.API_URL}/functions/v1/cleanup`, {
        method: "POST", headers: { apikey: status.SECRET_KEY! },
      });
    }
    const id = sql(`select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/cleanup',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'apikey', (select decrypted_secret from vault.decrypted_secrets where name = 'cleanup_key')),
      body := '{}'::jsonb, timeout_milliseconds := 30000)`);
    for (let i = 0; i < 15; i++) {
      const code = sql(`select status_code from net._http_response where id = ${Number(id)}`);
      if (code) return { status: Number(code) };
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("the cleanup call got no response");
  }
  const stored = (id: string) =>
    Number(sql(`select count(*) from storage.objects where bucket_id = 'drops' and name like '${id}/%'`));

  it("refuses callers without the secret key", async () => {
    const response = await fetch(`${status.API_URL}/functions/v1/cleanup`, {
      method: "POST", headers: { apikey: status.PUBLISHABLE_KEY },
    });
    expect(response.status).toBe(401);
  });
  it("deletes 20 files at once, the row after 10 minutes, and leaves open sessions alone", async () => {
    const member = await joinConfirmed(pc, phone, session);
    for (let i = 0; i < 20; i++) await put(phone, (await reserve(phone, member)).path);
    const other = await user();
    const otherSession = await startSession(other);
    const otherMember = await joinConfirmed(other, stranger, otherSession);
    await put(stranger, (await reserve(stranger, otherMember)).path);
    expect(stored(session)).toBe(20);

    await rpc(pc, "end_session", { p_session_id: session });
    expect((await run()).status).toBe(200);
    expect(stored(session)).toBe(0);
    expect(stored(otherSession)).toBe(1);
    const rows = () => sql(`select count(*) from sessions where id = '${session}'`);
    expect(rows()).toBe("1");

    sql(`update sessions set closed_at = now() - interval '11 minutes' where id = '${session}'`);
    // Each run handles 50 sessions, so earlier test sessions can take a few runs.
    for (let i = 0; i < 5 && rows() !== "0"; i++) await run();
    expect(rows()).toBe("0");
    await rpc(other, "end_session", { p_session_id: otherSession });
  });
  it.skipIf(remote)("deletes files first, even behind a flood of empty sessions", async () => {
    const member = await joinConfirmed(pc, phone, session);
    await put(phone, (await reserve(phone, member)).path);
    await rpc(pc, "end_session", { p_session_id: session });
    sql(`insert into sessions (pc_user_id, public_key, closed_at)
      select pc_user_id, public_key, now() - interval '1 hour' from sessions, generate_series(1, 120)
      where id = '${session}'`);
    await run();
    expect(stored(session)).toBe(0);
    sql("delete from sessions where closed_at < now() - interval '50 minutes'");
  });
  it("keeps the row while a file is left, so the next run tries again", async () => {
    const member = await joinConfirmed(pc, phone, session);
    await put(phone, (await reserve(phone, member)).path);
    sql(`update sessions set closed_at = now() - interval '11 minutes' where id = '${session}'`);
    expect(sql(`select public.cleanup_delete_session('${session}')`)).toBe("f");
    await run();
    expect(sql(`select count(*) from sessions where id = '${session}'`)).toBe("0");
  });
  it("closes abandoned sessions and removes old anonymous users with none left", async () => {
    sql(`update sessions set last_seen_at = now() - interval '6 minutes' where id = '${session}'`);
    const [old, busy] = await Promise.all([user(), user()]);
    const idOf = async (client: SupabaseClient) => (await client.auth.getSession()).data.session!.user.id;
    const [oldId, busyId] = [await idOf(old), await idOf(busy)];
    await startSession(busy);
    sql(`update auth.users set created_at = now() - interval '25 hours' where id in ('${oldId}', '${busyId}')`);
    await run();
    expect(sql(`select closed_at is not null from sessions where id = '${session}'`)).toBe("t");
    expect(sql(`select id from auth.users where id in ('${oldId}', '${busyId}')`)).toBe(busyId);
  });
});
