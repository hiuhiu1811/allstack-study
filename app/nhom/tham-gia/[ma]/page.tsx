"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider.tsx";
import { groups } from "@/lib/group-store.ts";

type Info = Awaited<ReturnType<typeof groups.inviteInfo>>;

export default function JoinPage() {
  const { ma } = useParams<{ ma: string }>();
  const code = (ma ?? "").replace(/[^\w-]/g, "");
  const router = useRouter();
  const { demo, user } = useAuth();
  const [info, setInfo] = useState<Info | undefined>(undefined);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (demo) return;
    groups.inviteInfo(code).then(setInfo).catch((e) => { setInfo(null); setErr((e as Error).message); });
  }, [code, demo]);

  const join = async () => {
    setBusy(true);
    setErr("");
    try {
      router.replace("/nhom/" + (await groups.join(code)));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  const box = (children: React.ReactNode) => <div className="card" style={{ maxWidth: 520, margin: "30px auto", textAlign: "center" }}>{children}</div>;
  if (demo) return box(<><h1>Chưa tham gia được</h1><p className="muted">Chế độ thử chưa nối cơ sở dữ liệu nên chưa mời hay tham gia nhóm được.</p><Link className="btn" href="/nhom">Về Nhóm của tôi</Link></>);
  if (info === undefined) return box(<div className="muted">Đang kiểm tra link mời…</div>);
  if (!info) return box(<><h1>Link mời không đúng</h1><p className="muted">Link có thể đã bị xóa hoặc gõ sai. Nhờ trưởng nhóm gửi link mới.</p>{err && <div className="err">{err}</div>}<Link className="btn" href="/nhom">Về Nhóm của tôi</Link></>);
  if (info.already) return box(<><h1>Bạn đã ở trong nhóm {info.group_name}</h1><Link className="btn primary" href={"/nhom/" + info.group_id}>Mở nhóm</Link></>);
  const wrongEmail = !!info.email && info.email.toLowerCase() !== (user?.email ?? "").toLowerCase();
  return box(
    <>
      <h1>Tham gia nhóm “{info.group_name}”?</h1>
      {info.expired ? <div className="err">Link mời đã hết hạn. Nhờ trưởng nhóm tạo link mới.</div>
        : wrongEmail ? <div className="warn">Lời mời này dành cho <b>{info.email}</b>. Bạn đang đăng nhập bằng {user?.email}. Hãy đăng xuất rồi đăng nhập đúng email.</div>
        : <p className="muted">Khi tham gia, các thành viên thấy tên và email của bạn, việc được giao và giờ bận trên lịch (chỉ giờ, không thấy nội dung).</p>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ justifyContent: "center", marginTop: 10 }}>
        <Link className="btn" href="/nhom">Để sau</Link>
        <button className="btn primary" disabled={busy || info.expired || wrongEmail} onClick={join}>Tham gia nhóm</button>
      </div>
    </>,
  );
}
