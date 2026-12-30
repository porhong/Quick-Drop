/** Every call to Supabase. Nothing here receives a private key or the QR secret. */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "../utils/supabase";
import { AppError, fromServer } from "./errors";
import { getCaptchaToken } from "./turnstile";

export const BUCKET = "drops";

export interface MemberRow {
  id: string;
  session_id: string;
  user_id: string;
  join_token_id: string;
  kem_ciphertext: string | null;
  confirm_tag: string | null;
  confirmed_at: string | null;
}

export interface FileRow {
  id: string;
  session_id: string;
  member_id: string;
  storage_path: string;
  size_bytes: number;
  header: string;
  status: "pending" | "ready";
  created_at: string;
}

/** Signs in anonymously, or keeps the current identity if the server still knows it. */
export async function ensureSignedIn(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    // The cleanup job deletes old anonymous users, so a saved one may be gone.
    const { error } = await supabase.auth.getUser();
    if (!error) return;
    if (error.name === "AuthRetryableFetchError") throw new AppError("network");
    await supabase.auth.signOut({ scope: "local" });
  }
  const captchaToken = await getCaptchaToken();
  const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
  if (error) {
    // For whoever sets the project up, e.g. "anonymous_provider_disabled".
    console.error("Anonymous sign-in failed:", error.code);
    throw new AppError(error.name === "AuthRetryableFetchError" ? "network" : "not_signed_in");
  }
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw fromServer(error);
  return data as T;
}

async function callRow<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const row = (await call<T[]>(name, args))[0];
  if (!row) throw new AppError("network");
  return row;
}

export const startSession = (publicKey: string) =>
  callRow<{ session_id: string; expires_at: string; server_now: string }>("start_session", {
    p_public_key: publicKey,
  });

export const createJoinToken = (sessionId: string, tokenHash: string) =>
  callRow<{ token_id: string; expires_at: string }>("create_join_token", {
    p_session_id: sessionId,
    p_token_hash: tokenHash,
  });

export const joinSession = (token: string) =>
  callRow<{
    session_id: string;
    member_id: string;
    public_key: string;
    expires_at: string;
    server_now: string;
  }>("join_session", { p_token: token });

export const submitHandshake = (memberId: string, ciphertext: string, tag: string) =>
  call<void>("submit_handshake", { p_member_id: memberId, p_ciphertext: ciphertext, p_tag: tag });

export const confirmMember = (memberId: string) =>
  call<void>("confirm_member", { p_member_id: memberId });

export const addFile = (memberId: string, fileId: string, size: number, header: string) =>
  call<string>("add_file", {
    p_member_id: memberId,
    p_file_id: fileId,
    p_size: size,
    p_header: header,
  });

export const completeFile = (fileId: string) => call<void>("complete_file", { p_file_id: fileId });
export const cancelFile = (fileId: string) => call<void>("cancel_file", { p_file_id: fileId });
/** Hides a sent file from the PC at once, then deletes it from storage. */
export async function deleteFile(fileId: string): Promise<void> {
  const path = await call<string | null>("remove_file", { p_file_id: fileId });
  if (!path) return;
  // The PC can no longer see the file. If this part fails, the cleanup job deletes it.
  const { error } = await supabase.storage.from(BUCKET).remove([path]);
  if (!error) await call("remove_file", { p_file_id: fileId }).catch(() => {});
}
export const touchSession = (id: string) => call<void>("touch_session", { p_session_id: id });
export const extendSession = (id: string, minutes: number) =>
  callRow<{ expires_at: string; server_now: string }>("extend_session", {
    p_session_id: id,
    p_minutes: minutes,
  });
export const endSession = (id: string) => call<void>("end_session", { p_session_id: id });

/** When the session ends, or null when it has closed: its row is no longer readable. */
export async function sessionEnd(sessionId: string): Promise<string | null> {
  const { data, error } = await supabase.from("sessions").select("expires_at").eq("id", sessionId);
  if (error) throw fromServer(error);
  return (data[0]?.expires_at as string | undefined) ?? null;
}

export async function listMembers(sessionId: string): Promise<MemberRow[]> {
  const { data, error } = await supabase
    .from("session_members")
    .select("id, session_id, user_id, join_token_id, kem_ciphertext, confirm_tag, confirmed_at")
    .eq("session_id", sessionId)
    .order("joined_at");
  if (error) throw fromServer(error);
  return data as MemberRow[];
}

export async function listReadyFiles(sessionId: string): Promise<FileRow[]> {
  const { data, error } = await supabase
    .from("files")
    .select("id, session_id, member_id, storage_path, size_bytes, header, status, created_at")
    .eq("session_id", sessionId)
    .eq("status", "ready")
    .order("created_at");
  if (error) throw fromServer(error);
  return data as FileRow[];
}

/**
 * Supabase's CDN keeps a copy per login and address, and serves it without asking the
 * access rules again. A one-time address makes every download go through the rules.
 */
export async function downloadCiphertext(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .download(path, { cacheNonce: crypto.randomUUID() }, { cache: "no-store" });
  if (error) throw new AppError("network");
  return data;
}

/** Listens for the empty "changed" signal. Also fires on each (re)connection. */
export function listenForChanges(sessionId: string, onChange: () => void): () => void {
  const channel: RealtimeChannel = supabase
    .channel(`session:${sessionId}`, { config: { private: true } })
    .on("broadcast", { event: "changed" }, onChange)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") onChange();
    });
  return () => void supabase.removeChannel(channel);
}
