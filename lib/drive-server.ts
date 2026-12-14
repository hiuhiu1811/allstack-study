// Gọi Google Drive bằng REST (fetch), CHỈ dùng trong route máy chủ (app/api/drive/...).
// Quyền duy nhất xin Google: drive.file (chỉ file do web tạo hoặc người dùng tự chọn qua web).

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { admin } from "./supabase-admin.ts";
import {
  aggregateRevisions, DRIVE_SCOPE, FOLDER_MIME, permDiff, SUBFOLDERS,
  type ContribData, type GroupDrive, type GroupFile, type PermRow, type Revision,
} from "./drive.ts";

const API = "https://www.googleapis.com/drive/v3";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Tên các biến môi trường của phần Drive còn thiếu trên máy chủ (để trang Drive nhóm hướng dẫn đúng chỗ). */
export function missingEnv(): string[] {
  return ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "NEXT_PUBLIC_GOOGLE_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"].filter((k) => !process.env[k]);
}

/** Số dự án Google Cloud (phần số đầu của Client ID), Google Picker cần để cấp quyền drive.file cho file được chọn. */
export function googleAppId(): string {
  return /^(\d+)-/.exec(process.env.GOOGLE_CLIENT_ID ?? "")?.[1] ?? "";
}

export class DriveError extends Error {
  constructor(message: string, public status = 400, public reconnect = false) {
    super(message);
  }
}

// ---------------- Mã "state" của OAuth: ký bằng HMAC, kèm mã ngẫu nhiên lưu ở cookie để chống giả mạo ----------------
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (s: string) => createHmac("sha256", process.env.GOOGLE_CLIENT_SECRET ?? "").update(s).digest("base64url");

export function makeState(userId: string, back: string): { state: string; nonce: string } {
  const nonce = randomBytes(16).toString("base64url");
  const body = b64(JSON.stringify({ u: userId, b: back, n: nonce, e: Date.now() + 15 * 60_000 }));
  return { state: body + "." + sign(body), nonce };
}

export function readState(state: string, nonce: string): { userId: string; back: string } | null {
  const [body, sig] = state.split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { u: string; b: string; n: string; e: number };
    if (p.e < Date.now() || !nonce || p.n !== nonce) return null;
    return { userId: p.u, back: p.b };
  } catch {
    return null;
  }
}

export function authUrl(redirectUri: string, state: string, loginHint: string): string {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${DRIVE_SCOPE}`,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  if (loginHint) q.set("login_hint", loginHint);
  return "https://accounts.google.com/o/oauth2/v2/auth?" + q;
}

/** Đổi mã Google trả về lấy refresh token, lưu vào drive_tokens. */
export async function exchangeCode(code: string, redirectUri: string, userId: string): Promise<void> {
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, redirect_uri: redirectUri, grant_type: "authorization_code",
      client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  });
  const j = (await r.json().catch(() => ({}))) as { refresh_token?: string; access_token?: string; scope?: string; id_token?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new DriveError("Google không trả mã truy cập: " + (j.error_description ?? r.status));
  if (!(j.scope ?? "").split(" ").includes(DRIVE_SCOPE)) throw new DriveError("Bạn chưa tích ô cho phép web dùng Google Drive. Bấm Kết nối Drive lại và tích ô đó.");
  if (!j.refresh_token) throw new DriveError("Google không trả khóa dùng lâu dài. Vào myaccount.google.com/permissions gỡ quyền của AllStack rồi kết nối lại.");
  let email = "";
  try {
    // id_token nhận trực tiếp từ Google qua HTTPS nên chỉ cần đọc phần thân
    email = String(JSON.parse(Buffer.from((j.id_token ?? "").split(".")[1] ?? "", "base64url").toString()).email ?? "").toLowerCase();
  } catch { /* không có email cũng được */ }
  const { error } = await admin().from("drive_tokens").upsert({
    user_id: userId, google_email: email, refresh_token: j.refresh_token, scope: j.scope ?? "", updated_at: new Date().toISOString(),
  });
  if (error) throw new DriveError("Chưa lưu được kết nối Drive: " + error.message + " (đã chạy file supabase/07-drive.sql chưa?)", 500);
  tokenCache.set(userId, { token: j.access_token, exp: Date.now() + 50 * 60_000 });
}

// ---------------- Mã truy cập ngắn hạn (lấy từ refresh token, nhớ tạm ~50 phút) ----------------
const tokenCache = new Map<string, { token: string; exp: number }>();

export async function hasDrive(userId: string): Promise<{ connected: boolean; email: string }> {
  const { data } = await admin().from("drive_tokens").select("google_email").eq("user_id", userId).maybeSingle();
  return { connected: !!data, email: data?.google_email ?? "" };
}

export async function accessToken(userId: string, whose = "Bạn"): Promise<string> {
  const c = tokenCache.get(userId);
  if (c && c.exp > Date.now()) return c.token;
  const { data } = await admin().from("drive_tokens").select("refresh_token").eq("user_id", userId).maybeSingle();
  if (!data) throw new DriveError(`${whose} chưa kết nối Google Drive.`, 409, true);
  const r = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token", refresh_token: data.refresh_token,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "", client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !j.access_token) {
    if (j.error === "invalid_grant") {
      // Người dùng gỡ quyền, hoặc khóa hết hạn (ứng dụng Google còn ở chế độ Testing thì khóa chỉ sống 7 ngày)
      await admin().from("drive_tokens").delete().eq("user_id", userId);
      throw new DriveError(`Kết nối Google Drive của ${whose === "Bạn" ? "bạn" : whose} đã hết hạn. Cần bấm "Kết nối Drive" lại.`, 409, true);
    }
    throw new DriveError("Google chưa cấp mã truy cập: " + (j.error ?? r.status), 502);
  }
  tokenCache.set(userId, { token: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000 });
  return j.access_token;
}

/** Gọi Drive API. Lỗi 401 thì bỏ mã nhớ tạm để lần sau lấy mới. */
export async function gfetch<T = Record<string, unknown>>(userId: string, path: string, init: RequestInit = {}): Promise<T> {
  const token = await accessToken(userId);
  const r = await fetch(API + path, {
    ...init,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...(init.headers ?? {}) },
  });
  if (r.status === 204) return {} as T;
  const j = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) {
    if (r.status === 401) tokenCache.delete(userId);
    throw new DriveError(driveMsg(r.status, j.error?.message ?? ""), r.status === 404 ? 404 : 502);
  }
  return j;
}

function driveMsg(status: number, m: string): string {
  if (status === 404) return "Google Drive không thấy file/thư mục (đã bị xóa, hoặc web không còn quyền với nó).";
  if (status === 403 && /has not been used|disabled/i.test(m)) return "Chưa bật Google Drive API trong Google Cloud Console.";
  if (status === 403) return "Google Drive từ chối: " + m;
  return `Lỗi Google Drive (${status}): ${m}`;
}

// ---------------- Thư mục nhóm ----------------
const FILE_FIELDS = "id,name,mimeType,webViewLink,modifiedTime,lastModifyingUser(displayName,emailAddress)";
export interface DriveFile { id: string; name: string; mimeType: string; webViewLink?: string; modifiedTime?: string; lastModifyingUser?: { displayName?: string; emailAddress?: string } }

export async function createFile(userId: string, name: string, mimeType: string, parent?: string): Promise<DriveFile> {
  return gfetch<DriveFile>(userId, `/files?fields=${FILE_FIELDS}&supportsAllDrives=true`, {
    method: "POST",
    body: JSON.stringify({ name, mimeType, ...(parent ? { parents: [parent] } : {}) }),
  });
}

export async function getFile(userId: string, fileId: string): Promise<DriveFile> {
  return gfetch<DriveFile>(userId, `/files/${encodeURIComponent(fileId)}?fields=${FILE_FIELDS}&supportsAllDrives=true`);
}

/** Tạo thư mục nhóm và 4 thư mục con trong Drive của userId. */
export async function createGroupFolder(userId: string, groupName: string): Promise<{ folder: DriveFile; subfolders: Record<string, string> }> {
  const folder = await createFile(userId, `AllStack - ${groupName}`.slice(0, 120), FOLDER_MIME);
  const subs: Record<string, string> = {};
  for (const s of SUBFOLDERS) subs[s.key] = (await createFile(userId, s.name, FOLDER_MIME, folder.id)).id;
  return { folder, subfolders: subs };
}

export async function getGroupDrive(groupId: string): Promise<GroupDrive | null> {
  const { data } = await admin().from("group_drive").select("*").eq("group_id", groupId).maybeSingle();
  return (data as GroupDrive | null) ?? null;
}

/**
 * Đồng bộ quyền chỉnh sửa thư mục nhóm với danh sách thành viên: vào nhóm thì cấp, rời nhóm thì thu hồi.
 * Chỉ gọi Google khi có thay đổi. Trả về số quyền đã cấp / thu hồi và lỗi (nếu có).
 */
export async function syncPerms(groupId: string): Promise<{ granted: number; revoked: number; errors: string[] }> {
  const sb = admin();
  const out = { granted: 0, revoked: 0, errors: [] as string[] };
  const drive = await getGroupDrive(groupId);
  if (!drive) return out;
  const [{ data: ms }, { data: ps }, { data: tok }] = await Promise.all([
    sb.from("group_members").select("user_id,email").eq("group_id", groupId),
    sb.from("group_drive_perms").select("user_id,email,permission_id").eq("group_id", groupId),
    sb.from("drive_tokens").select("google_email").eq("user_id", drive.owner_id).maybeSingle(),
  ]);
  const diff = permDiff(ms ?? [], (ps ?? []) as PermRow[], drive.owner_id, [tok?.google_email ?? ""]);
  if (!diff.grant.length && !diff.revoke.length) return out;

  const root = encodeURIComponent(drive.folder_id);
  for (const p of diff.revoke) {
    try {
      await gfetch(drive.owner_id, `/files/${root}/permissions/${encodeURIComponent(p.permission_id)}?supportsAllDrives=true`, { method: "DELETE" });
    } catch (e) {
      if (!(e instanceof DriveError && e.status === 404)) { out.errors.push(`thu hồi ${p.email}: ${(e as Error).message}`); continue; }
    }
    await sb.from("group_drive_perms").delete().eq("group_id", groupId).eq("user_id", p.user_id);
    out.revoked++;
  }
  for (const g of diff.grant) {
    try {
      const perm = await gfetch<{ id: string }>(drive.owner_id, `/files/${root}/permissions?sendNotificationEmail=false&supportsAllDrives=true&fields=id`, {
        method: "POST",
        body: JSON.stringify({ role: "writer", type: "user", emailAddress: g.email }),
      });
      await sb.from("group_drive_perms").upsert({ group_id: groupId, user_id: g.user_id, email: g.email, permission_id: perm.id });
      out.granted++;
    } catch (e) {
      out.errors.push(`cấp quyền ${g.email}: ${(e as Error).message}`);
      if (e instanceof DriveError && e.reconnect) break; // trưởng nhóm cần kết nối lại, thử tiếp vô ích
    }
  }
  return out;
}

// ---------------- Số liệu đóng góp ----------------
async function listRevisions(userId: string, fileId: string): Promise<Revision[]> {
  const out: Revision[] = [];
  let page = "";
  for (let i = 0; i < 10; i++) {
    const q = `?pageSize=1000&fields=nextPageToken,revisions(id,modifiedTime,lastModifyingUser(displayName,emailAddress))${page ? "&pageToken=" + encodeURIComponent(page) : ""}`;
    const j = await gfetch<{ revisions?: Revision[]; nextPageToken?: string }>(userId, `/files/${encodeURIComponent(fileId)}/revisions${q}`);
    out.push(...(j.revisions ?? []));
    if (!j.nextPageToken) break;
    page = j.nextPageToken;
  }
  return out;
}

/** Lấy lịch sử sửa của mọi file trong danh sách nhóm (tối đa 150 file), cập nhật giờ sửa gần nhất, lưu vào group_contrib_cache. */
export async function refreshContrib(groupId: string): Promise<{ data: ContribData; refreshed_at: string }> {
  const sb = admin();
  const drive = await getGroupDrive(groupId);
  const [{ data: fs }, { data: ms }] = await Promise.all([
    sb.from("group_files").select("*").eq("group_id", groupId).order("added_at", { ascending: false }).limit(150),
    sb.from("group_members").select("user_id").eq("group_id", groupId),
  ]);
  const files = (fs ?? []) as GroupFile[];
  const data: ContribData = { files: {}, aliases: {}, failed: [] };
  let i = 0;
  const work = async () => {
    while (i < files.length) {
      const f = files[i++];
      const who = f.created_by_web ? drive?.owner_id : f.access_user_id ?? drive?.owner_id;
      if (!who) { data.failed!.push(f.file_id); continue; }
      try {
        const [meta, revs] = await Promise.all([getFile(who, f.file_id), listRevisions(who, f.file_id)]);
        data.files[f.file_id] = aggregateRevisions(revs, f.created_by_web);
        await sb.from("group_files").update({
          name: meta.name, modified_time: meta.modifiedTime ?? null,
          last_editor: meta.lastModifyingUser?.displayName || meta.lastModifyingUser?.emailAddress || "",
        }).eq("id", f.id);
      } catch {
        data.failed!.push(f.file_id);
      }
    }
  };
  await Promise.all([work(), work(), work(), work()]); // 4 file cùng lúc cho nhanh mà không quá tải
  const ids = (ms ?? []).map((m) => m.user_id);
  if (ids.length) {
    const { data: toks } = await sb.from("drive_tokens").select("user_id,google_email").in("user_id", ids);
    for (const t of toks ?? []) if (t.google_email) data.aliases![t.google_email] = t.user_id;
  }
  const refreshed_at = new Date().toISOString();
  await sb.from("group_contrib_cache").upsert({ group_id: groupId, data, refreshed_at });
  return { data, refreshed_at };
}
