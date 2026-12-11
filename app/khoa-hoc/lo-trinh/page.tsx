import Link from "next/link";

// Chỗ dành sẵn cho phần 4B (lộ trình học).
export default function RoadmapsPage() {
  return (
    <div className="card" style={{ maxWidth: 560, margin: "30px auto", textAlign: "center" }}>
      <h1>Lộ trình của tôi</h1>
      <p className="muted">Phần lộ trình học (tạo lộ trình, đưa vào lịch, đánh dấu đã xong) đang được làm và sẽ có ở bản sau.</p>
      <Link className="btn primary" href="/khoa-hoc">Về Thư viện khóa học</Link>
    </div>
  );
}
