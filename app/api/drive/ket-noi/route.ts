// Bắt đầu kết nối Google Drive: trả về link trang đồng ý của Google (chỉ xin quyền drive.file).
import { authUrl, googleConfigured, makeState } from "@/lib/drive-server.ts";
import { callerFrom, siteOrigin } from "@/lib/server-auth.ts";
import { adminConfigured } from "@/lib/supabase-admin.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!adminConfigured() || !googleConfigured()) {
    return Response.json({ error: "Máy chủ chưa cấu hình GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET hoặc SUPABASE_SERVICE_ROLE_KEY." }, { status: 503 });
  }
  const who = await callerFrom(req);
  if (!who) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { back?: string };
  // Chỉ cho quay về một trang trong web (chặn chuyển hướng ra ngoài)
  const back = typeof body.back === "string" && /^\/[\w\-/]*$/.test(body.back) ? body.back : "/nhom";
  const { state, nonce } = makeState(who.id, back);
  const url = authUrl(siteOrigin(req) + "/api/drive/callback", state, who.email);
  return Response.json({ url }, {
    headers: { "set-cookie": `allstack_drive_nonce=${nonce}; Path=/api/drive/callback; Max-Age=900; HttpOnly; Secure; SameSite=Lax` },
  });
}
