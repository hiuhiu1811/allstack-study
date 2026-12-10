import Link from "next/link";

// Phần 3B: sẽ làm ở giai đoạn sau
export default function VanBan() {
  return (
    <div className="card" style={{ maxWidth: 520, margin: "30px auto", textAlign: "center" }}>
      <h1>Văn bản hành chính đang được làm</h1>
      <p className="muted">Trong lúc chờ, bạn có thể dùng công cụ trình bày tiểu luận, khóa luận.</p>
      <Link className="btn primary" href="/cong-cu/tieu-luan">Trình bày tiểu luận</Link>
    </div>
  );
}
