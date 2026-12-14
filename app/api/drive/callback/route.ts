// Google chuyển người dùng về đây sau khi bấm Cho phép. Lưu refresh token rồi quay về trang nhóm.
import { exchangeCode, readState } from "@/lib/drive-server.ts";
import { siteOrigin } from "@/lib/server-auth.ts";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = siteOrigin(req);
  const nonce = /(?:^|;\s*)allstack_drive_nonce=([\w-]+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? "";
  const st = readState(url.searchParams.get("state") ?? "", nonce);
  const back = st?.back ?? "/nhom";
  const go = (msg: string) => {
    const to = new URL(origin + back);
    to.searchParams.set("drive", msg);
    return new Response(null, {
      status: 302,
      headers: { location: to.toString(), "set-cookie": "allstack_drive_nonce=; Path=/api/drive/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax" },
    });
  };
  if (!st) return go("Liên kết kết nối Drive đã hết hạn hoặc không hợp lệ. Bấm Kết nối Drive lại.");
  const err = url.searchParams.get("error");
  if (err) return go(err === "access_denied" ? "Bạn đã không cho phép web dùng Google Drive." : "Google báo lỗi: " + err);
  const code = url.searchParams.get("code");
  if (!code) return go("Google không trả mã xác nhận.");
  try {
    await exchangeCode(code, origin + "/api/drive/callback", st.userId);
    return go("ok");
  } catch (e) {
    return go((e as Error).message);
  }
}
