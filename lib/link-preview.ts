// Đọc tiêu đề và ảnh của một trang web (thẻ og:title, og:image...). Không dùng AI.
// Phần mạng nằm ở app/api/link-preview/route.ts; ở đây chỉ có các hàm thuần để kiểm thử được.

export interface LinkMeta {
  title: string;
  description: string;
  image: string;
  siteName: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function attr(tag: string, name: string): string | null {
  const re = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = re.exec(tag);
  if (!m) return null;
  return m[2] ?? m[3] ?? m[4] ?? "";
}

/** Lấy thông tin từ HTML. baseUrl dùng để đổi link ảnh tương đối thành đầy đủ. */
export function parseMeta(html: string, baseUrl: string): LinkMeta {
  const head = html.slice(0, 300_000);
  const metas: Record<string, string> = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = (attr(tag, "property") ?? attr(tag, "name") ?? "").toLowerCase();
    const content = attr(tag, "content");
    if (key && content != null && !(key in metas)) metas[key] = decodeEntities(content).trim();
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "";
  const title = metas["og:title"] || metas["twitter:title"] || decodeEntities(titleTag).replace(/\s+/g, " ").trim();
  const description = metas["og:description"] || metas["description"] || metas["twitter:description"] || "";
  let image = metas["og:image"] || metas["og:image:url"] || metas["twitter:image"] || "";
  if (image) {
    try {
      const u = new URL(image, baseUrl);
      image = u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
    } catch {
      image = "";
    }
  }
  return {
    title: title.slice(0, 200),
    description: description.slice(0, 1000),
    image: image.slice(0, 1000),
    siteName: (metas["og:site_name"] || "").slice(0, 100),
  };
}

/** Địa chỉ IP nội bộ (không cho máy chủ gọi tới, tránh bị lợi dụng dò mạng nội bộ). */
export function isPrivateIp(ip: string): boolean {
  const v4 = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(v4);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const x = ip.toLowerCase();
  return x === "::" || x === "::1" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe80");
}
