// Đọc tiêu đề và ảnh (og:title, og:image) của một link để điền sẵn form Đề xuất khóa học.
// Không dùng AI. Giới hạn 5 giây, chỉ đọc tối đa 1 MB, không gọi tới địa chỉ mạng nội bộ.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { platformFromUrl, validUrl } from "@/lib/courses.ts";
import { isPrivateIp, parseMeta } from "@/lib/link-preview.ts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 5000;

async function safeHost(u: URL): Promise<boolean> {
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (isIP(host)) return !isPrivateIp(host);
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

async function readLimited(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  reader.cancel().catch(() => {});
  const buf = new Uint8Array(Math.min(total, MAX_BYTES));
  let off = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.min(c.length, buf.length - off));
    buf.set(part, off);
    off += part.length;
    if (off >= buf.length) break;
  }
  return new TextDecoder("utf-8").decode(buf);
}

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("url")?.trim() ?? "";
  if (!validUrl(raw)) return Response.json({ error: "Link không hợp lệ. Link phải bắt đầu bằng http:// hoặc https://" }, { status: 400 });

  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(raw);
  try {
    // Tự đi theo chuyển hướng (tối đa 4 lần), kiểm tra địa chỉ ở mỗi bước
    for (let hop = 0; hop < 5; hop++) {
      if (!(await safeHost(url))) return Response.json({ error: "Không đọc được địa chỉ này." }, { status: 400 });
      const res = await fetch(url, {
        redirect: "manual",
        signal: deadline,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AllStackLinkPreview/1.0)", Accept: "text/html,application/xhtml+xml" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = new URL(res.headers.get("location")!, url);
        if (url.protocol !== "http:" && url.protocol !== "https:") break;
        continue;
      }
      if (!res.ok) return Response.json({ error: `Trang trả về lỗi ${res.status}. Bạn tự điền thông tin nhé.` }, { status: 502 });
      const type = res.headers.get("content-type") ?? "";
      if (!/html/i.test(type)) return Response.json({ error: "Link không phải trang web. Bạn tự điền thông tin nhé." }, { status: 415 });
      const html = await readLimited(res);
      const meta = parseMeta(html, url.toString());
      return Response.json({ ...meta, platform: meta.siteName || platformFromUrl(url.toString()), finalUrl: url.toString() });
    }
    return Response.json({ error: "Link chuyển hướng quá nhiều lần." }, { status: 400 });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return Response.json(
      { error: timeout ? "Trang phản hồi quá 5 giây. Bạn tự điền thông tin nhé." : "Không đọc được trang. Bạn tự điền thông tin nhé." },
      { status: 504 },
    );
  }
}
