"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { store } from "@/lib/store.ts";
import { courseStore, type Role } from "@/lib/course-store.ts";
import { useAuth } from "./AuthProvider.tsx";

const AREAS = [
  { href: "/", label: "Cá nhân", match: (p: string) => !p.startsWith("/sap-co") && !p.startsWith("/cong-cu") && !p.startsWith("/nhom") },
  { href: "/nhom", label: "Nhóm", match: (p: string) => p.startsWith("/nhom") },
  { href: "/", label: "Cá nhân", match: (p: string) => !["/sap-co", "/cong-cu", "/khoa-hoc", "/quan-tri"].some((x) => p.startsWith(x)) },
  { href: "/sap-co?k=nhom", label: "Nhóm", match: () => false },
  { href: "/cong-cu", label: "Công cụ", match: (p: string) => p.startsWith("/cong-cu") },
  { href: "/khoa-hoc", label: "Khóa học", match: (p: string) => p.startsWith("/khoa-hoc") },
];

const SUB: { href: string; label: string; soon?: boolean }[] = [
  { href: "/", label: "Hôm nay" },
  { href: "/lich", label: "Lịch" },
  { href: "/nhap-lich", label: "Nhập lịch" },
  { href: "/ghi-chu", label: "Ghi chú" },
  { href: "/pomodoro", label: "Pomodoro" },
];

// Menu con của khu Công cụ
const TOOL_SUB: { href: string; label: string; soon?: boolean }[] = [
  { href: "/cong-cu/tieu-luan", label: "Tiểu luận, khóa luận" },
  { href: "/cong-cu/van-ban", label: "Văn bản hành chính", soon: true },
];

// Menu con của khu Nhóm: trong một nhóm thì có các trang con của nhóm đó
function groupSub(path: string): { href: string; label: string; soon?: boolean; exact?: boolean }[] {
  const id = /^\/nhom\/([^/]+)/.exec(path)?.[1];
  if (!id || id === "tham-gia") return [{ href: "/nhom", label: "Nhóm của tôi", exact: true }];
  const base = "/nhom/" + id;
  return [
    { href: "/nhom", label: "← Nhóm của tôi", exact: true },
    { href: base, label: "Tổng quan", exact: true },
    { href: base + "/phan-cong", label: "Phân công" },
    { href: base + "/lich-hop", label: "Lịch họp" },
    { href: base + "/dong-gop", label: "Đóng góp", soon: true },
  ];
}

const AFTER_LOGIN = "allstack_after_login";

// Không cần đăng nhập
// Menu con của khu Khóa học
const COURSE_SUB: { href: string; label: string; soon?: boolean }[] = [
  { href: "/khoa-hoc", label: "Thư viện" },
  { href: "/khoa-hoc/de-xuat", label: "Đề xuất khóa học" },
  { href: "/khoa-hoc/lo-trinh", label: "Lộ trình của tôi", soon: true },
];

// Menu con của khu Quản trị, theo vai trò
function adminSub(role: Role, mediaAdmin: boolean) {
  const out: { href: string; label: string; soon?: boolean }[] = [];
  if (role === "admin" || role === "moderator") out.push({ href: "/quan-tri/duyet", label: "Kiểm duyệt" });
  if (role === "admin") out.push({ href: "/quan-tri/nguoi-dung", label: "Người dùng và từ cấm" });
  if (mediaAdmin) out.push({ href: "/quan-tri/am-thanh", label: "Âm thanh và ảnh" });
  return out;
}

/** Mục menu con đang mở: mục có đường dẫn khớp dài nhất. */
function activeHref(path: string, items: { href: string }[]): string {
  let best = "";
  for (const s of items) {
    const ok = path === s.href || (s.href !== "/" && path.startsWith(s.href + "/"));
    if (ok && s.href.length > best.length) best = s.href;
  }
  return best;
}

// Không cần đăng nhập (PUBLIC_EXACT: chỉ đúng trang đó, không gồm trang con)
const PUBLIC = ["/dang-nhap", "/sap-co", "/cong-cu"];
const PUBLIC_EXACT = ["/khoa-hoc"];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { user, loading, demo, signOut } = useAuth();
  const [menu, setMenu] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [role, setRole] = useState<Role>("guest");
  const isPublic = PUBLIC.some((p) => path.startsWith(p)) || PUBLIC_EXACT.includes(path);
  const needLogin = !demo && !loading && !user && !isPublic;

  useEffect(() => {
    if (!needLogin) return;
    // Mở link mời nhóm khi chưa đăng nhập: nhớ link để quay lại sau khi đăng nhập
    if (path.startsWith("/nhom/tham-gia/")) localStorage.setItem(AFTER_LOGIN, path);
    router.replace("/dang-nhap");
  }, [needLogin, router, path]);

  useEffect(() => {
    if (!user) return;
    const back = localStorage.getItem(AFTER_LOGIN);
    if (back) {
      localStorage.removeItem(AFTER_LOGIN);
      if (back !== path) router.replace(back);
    }
  }, [user, path, router]);

  // Chỉ quản trị viên mới thấy mục tải âm thanh/ảnh
  useEffect(() => {
    if (user && !demo) {
      store.isAdmin().then(setAdmin).catch(() => setAdmin(false));
      courseStore.myRole().then(setRole).catch(() => setRole("member"));
    } else {
      setAdmin(false);
      setRole("guest");
    }
  }, [user, demo]);

  useEffect(() => {
    const close = () => setMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const name = demo ? "Chế độ thử" : user?.user_metadata?.full_name || user?.email || "";
  const showSub = !path.startsWith("/dang-nhap") && !path.startsWith("/sap-co");
  const subItems = path.startsWith("/cong-cu") ? TOOL_SUB
    : path.startsWith("/khoa-hoc") ? COURSE_SUB
    : path.startsWith("/quan-tri") ? adminSub(role, admin)
    : SUB;
  const current = activeHref(path, subItems);

  return (
    <>
      <header>
        <div className="top">
          <Link href="/" className="logo" style={{ textDecoration: "none" }}>
            AllStack
          </Link>
          <nav className="areas">
            {AREAS.map((a) => (
              <Link key={a.label} href={a.href} className={a.match(path) && showSub ? "on" : ""}>
                {a.label}
              </Link>
            ))}
          </nav>
          {(user || demo) && (
            <div className="acc" onClick={(e) => e.stopPropagation()}>
              <button className="avatar" title="Tài khoản" onClick={() => setMenu(!menu)}>
                {(name[0] || "?").toUpperCase()}
              </button>
              <div className={"menu" + (menu ? " open" : "")}>
                <div className="muted" style={{ padding: "6px 10px", fontSize: 12.5 }}>{name}</div>
                <div className="sep" />
                <Link href="/cai-dat" onClick={() => setMenu(false)}>⚙ Cài đặt và nhắc việc</Link>
                {(role === "admin" || role === "moderator") && <Link href="/quan-tri/duyet" onClick={() => setMenu(false)}>🛡 Kiểm duyệt nội dung</Link>}
                {role === "admin" && <Link href="/quan-tri/nguoi-dung" onClick={() => setMenu(false)}>👥 Người dùng và từ cấm</Link>}
                {admin && <Link href="/quan-tri/am-thanh" onClick={() => setMenu(false)}>🎵 Quản trị âm thanh và ảnh</Link>}
                {!demo && (
                  <>
                    <div className="sep" />
                    <a
                      href="#"
                      onClick={async (e) => {
                        e.preventDefault();
                        await signOut();
                        router.replace("/dang-nhap");
                      }}
                    >
                      Đăng xuất
                    </a>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
        {showSub && (
          <nav className="subnav">
            {(path.startsWith("/cong-cu") ? TOOL_SUB : path.startsWith("/nhom") ? groupSub(path) : SUB).map((s: { href: string; label: string; soon?: boolean; exact?: boolean }) => (
              <Link key={s.label} href={s.href} className={(path === s.href || (!s.exact && s.href !== "/" && path.startsWith(s.href)) ? "on" : "") + (s.soon ? " soon" : "")}>
            {subItems.map((s) => (
              <Link key={s.label} href={s.href} className={(s.href === current ? "on" : "") + (s.soon ? " soon" : "")}>
                {s.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main>
        {demo && (
          <div className="demo">
            <b>Chế độ thử:</b> web chưa nối cơ sở dữ liệu nên lịch chỉ lưu trong trình duyệt này. Khi cài xong Supabase, mục này tự biến mất.
          </div>
        )}
        {loading || needLogin ? <div className="center">Đang tải…</div> : children}
      </main>
    </>
  );
}
