// Drive của nhóm (web gọi kèm "Authorization: Bearer <access token Supabase>"). Body: { action, groupId, ... }
// - state:         trạng thái kết nối, thư mục nhóm, danh sách file
// - picker-token:  mã truy cập ngắn hạn của chính người gọi để mở Google Picker
// - create-folder: (trưởng nhóm) tạo thư mục nhóm + 4 thư mục con trong Drive của mình, cấp quyền cho thành viên
// - create-doc:    tạo Docs/Sheets/Slides trong thư mục con đã chọn
// - add-files:     thêm file đã chọn bằng Google Picker vào danh sách nhóm
// - remove-file:   bỏ file khỏi danh sách nhóm (không xóa trong Drive)
// - sync:          đồng bộ quyền Drive theo thành viên (gọi sau khi có người vào/rời nhóm)
// - contrib:       số liệu đóng góp (tự lấy lại mỗi ngày một lần; force = nút Làm mới)
// - disconnect:    ngắt kết nối Drive của tôi
import {
  accessToken, createFile, createGroupFolder, DriveError, getFile, getGroupDrive, googleAppId, googleConfigured,
  hasDrive, missingEnv, refreshContrib, syncPerms,
} from "@/lib/drive-server.ts";
import { DOC_KINDS, isDriveId, shouldRefresh, SUBFOLDERS, type DocKind, type FolderKey, type GroupFile } from "@/lib/drive.ts";
import { callerFrom } from "@/lib/server-auth.ts";
import { admin, adminConfigured } from "@/lib/supabase-admin.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (error: string, status = 400, extra: object = {}) => Response.json({ error, ...extra }, { status });
const UUID = /^[0-9a-f-]{36}$/i;

interface Body {
  action?: string;
  groupId?: string;
  kind?: DocKind;
  name?: string;
  folder?: FolderKey;
  ids?: string[];
  id?: string;
  force?: boolean;
}

export async function POST(req: Request) {
  if (!adminConfigured()) return bad("Máy chủ chưa cấu hình SUPABASE_SERVICE_ROLE_KEY.", 503);
  const who = await callerFrom(req);
  if (!who) return bad("Chưa đăng nhập.", 401);
  const b = (await req.json().catch(() => ({}))) as Body;
  const sb = admin();

  try {
    if (b.action === "disconnect") {
      const { data } = await sb.from("drive_tokens").select("refresh_token").eq("user_id", who.id).maybeSingle();
      if (data) await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(data.refresh_token), { method: "POST" }).catch(() => {});
      await sb.from("drive_tokens").delete().eq("user_id", who.id);
      return Response.json({ ok: true });
    }
    if (b.action === "picker-token") {
      if (!googleConfigured()) return bad("Máy chủ chưa cấu hình Google.", 503);
      return Response.json({ token: await accessToken(who.id), appId: googleAppId(), apiKey: process.env.NEXT_PUBLIC_GOOGLE_API_KEY ?? "" });
    }

    if (!b.groupId || !UUID.test(b.groupId)) return bad("Thiếu mã nhóm.");
    const gid = b.groupId;

    // Ai đăng nhập cũng được nhờ đồng bộ quyền (kể cả người vừa rời nhóm): việc này chỉ đưa quyền Drive về đúng danh sách thành viên.
    if (b.action === "sync") {
      if (!googleConfigured()) return Response.json({ granted: 0, revoked: 0, errors: [] });
      return Response.json(await syncPerms(gid));
    }

    const { data: me } = await sb.from("group_members").select("role").eq("group_id", gid).eq("user_id", who.id).maybeSingle();
    if (!me) return bad("Bạn không ở trong nhóm này.", 403);
    const leader = me.role === "leader";
    const drive = await getGroupDrive(gid);

    if (b.action === "state") {
      const [mine, { data: files }, { data: perms }] = await Promise.all([
        googleConfigured() ? hasDrive(who.id) : Promise.resolve({ connected: false, email: "" }),
        sb.from("group_files").select("*").eq("group_id", gid).order("modified_time", { ascending: false, nullsFirst: false }).limit(300),
        sb.from("group_drive_perms").select("user_id").eq("group_id", gid),
      ]);
      return Response.json({
        configured: googleConfigured(),
        missing: missingEnv(),
        access: (perms ?? []).map((p) => p.user_id), // thành viên đã được cấp quyền sửa thư mục nhóm
        pickerReady: !!process.env.NEXT_PUBLIC_GOOGLE_API_KEY,
        me: mine,
        drive: drive && {
          owner_id: drive.owner_id,
          folder_id: drive.folder_id,
          folder_name: drive.folder_name,
          link: `https://drive.google.com/drive/folders/${drive.folder_id}`,
          subfolders: drive.subfolders,
        },
        files: files ?? [],
      });
    }

    if (!googleConfigured()) return bad("Máy chủ chưa cấu hình GOOGLE_CLIENT_ID và GOOGLE_CLIENT_SECRET.", 503);

    if (b.action === "create-folder") {
      if (!leader) return bad("Chỉ trưởng nhóm tạo được thư mục Drive của nhóm.", 403);
      if (drive) return bad("Nhóm đã có thư mục Drive rồi.", 409);
      const { data: g } = await sb.from("groups").select("name").eq("id", gid).maybeSingle();
      const { folder, subfolders } = await createGroupFolder(who.id, g?.name ?? "Nhóm");
      const { error } = await sb.from("group_drive").insert({ group_id: gid, owner_id: who.id, folder_id: folder.id, folder_name: folder.name, subfolders });
      if (error) return bad("Đã tạo thư mục trong Drive nhưng chưa lưu được: " + error.message, 500);
      const sync = await syncPerms(gid);
      return Response.json({ ok: true, link: folder.webViewLink, ...sync });
    }

    if (b.action === "create-doc") {
      if (!drive) return bad("Nhóm chưa có thư mục Drive. Trưởng nhóm cần bấm “Tạo thư mục Drive” trước.");
      const kind = b.kind && DOC_KINDS[b.kind] ? b.kind : null;
      const name = (b.name ?? "").trim().slice(0, 150);
      const folder = SUBFOLDERS.some((s) => s.key === b.folder) ? b.folder! : "nhap";
      if (!kind) return bad("Chọn loại tài liệu.");
      if (!name) return bad("Đặt tên cho tài liệu.");
      const f = await createFile(drive.owner_id, name, DOC_KINDS[kind].mime, drive.subfolders[folder] ?? drive.folder_id);
      const row = {
        group_id: gid, file_id: f.id, name: f.name, mime_type: f.mimeType, web_view_link: f.webViewLink ?? "",
        folder_key: folder, created_by_web: true, access_user_id: drive.owner_id, added_by: who.id,
        modified_time: f.modifiedTime ?? new Date().toISOString(), last_editor: "",
      };
      const { data, error } = await sb.from("group_files").insert(row).select().single();
      if (error) return bad("Đã tạo trong Drive nhưng chưa lưu vào danh sách: " + error.message, 500);
      return Response.json({ file: data });
    }

    if (b.action === "add-files") {
      const ids = (b.ids ?? []).filter(isDriveId).slice(0, 20);
      if (!ids.length) return bad("Chưa chọn file nào.");
      const added: GroupFile[] = [];
      const errors: string[] = [];
      for (const id of ids) {
        try {
          // Đọc bằng Drive của chính người chọn: chứng minh họ mở được file này
          const f = await getFile(who.id, id);
          const { data, error } = await sb.from("group_files").upsert({
            group_id: gid, file_id: f.id, name: f.name, mime_type: f.mimeType, web_view_link: f.webViewLink ?? "",
            folder_key: "", created_by_web: false, access_user_id: who.id, added_by: who.id,
            modified_time: f.modifiedTime ?? null,
            last_editor: f.lastModifyingUser?.displayName || f.lastModifyingUser?.emailAddress || "",
          }, { onConflict: "group_id,file_id", ignoreDuplicates: true }).select();
          if (error) errors.push(`${f.name}: ${error.message}`);
          else added.push(...((data ?? []) as GroupFile[]));
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
      return Response.json({ added, errors });
    }

    if (b.action === "remove-file") {
      if (!b.id || !UUID.test(b.id)) return bad("Thiếu mã file.");
      const { data: f } = await sb.from("group_files").select("added_by").eq("id", b.id).eq("group_id", gid).maybeSingle();
      if (!f) return bad("Không thấy file.", 404);
      if (!leader && f.added_by !== who.id) return bad("Chỉ người thêm file hoặc trưởng nhóm bỏ được file khỏi danh sách.", 403);
      await sb.from("group_files").delete().eq("id", b.id);
      return Response.json({ ok: true });
    }

    if (b.action === "contrib") {
      const { data: cache } = await sb.from("group_contrib_cache").select("data,refreshed_at").eq("group_id", gid).maybeSingle();
      const { count } = await sb.from("group_files").select("id", { count: "exact", head: true }).eq("group_id", gid);
      if (count && shouldRefresh(cache?.refreshed_at, Date.now(), !!b.force)) {
        return Response.json({ ...(await refreshContrib(gid)), fresh: true });
      }
      const note = b.force && cache ? "Số liệu vừa được lấy cách đây chưa tới 5 phút, chưa cần lấy lại." : "";
      return Response.json({ data: cache?.data ?? null, refreshed_at: cache?.refreshed_at ?? null, fresh: false, note });
    }

    return bad("Không rõ thao tác.");
  } catch (e) {
    if (e instanceof DriveError) {
      // Lỗi kết nối nằm ở Drive của trưởng nhóm (chủ thư mục), không phải của người đang bấm
      const drive = b.groupId && UUID.test(b.groupId) ? await getGroupDrive(b.groupId).catch(() => null) : null;
      const ownerProblem = e.reconnect && drive && drive.owner_id !== who.id && b.action !== "add-files" && b.action !== "picker-token";
      const msg = ownerProblem ? "Kết nối Google Drive của người tạo thư mục nhóm đã hết hạn. Nhờ trưởng nhóm vào trang Drive nhóm bấm “Kết nối Drive” lại." : e.message;
      return bad(msg, e.status, { reconnect: e.reconnect && !ownerProblem });
    }
    return bad("Lỗi máy chủ: " + (e as Error).message, 500);
  }
}
