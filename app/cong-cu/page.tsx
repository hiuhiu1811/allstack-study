import Link from "next/link";

export default function Tools() {
  return (
    <>
      <h1>Công cụ Word</h1>
      <p className="muted">Không cần đăng nhập. File được xử lý ngay trên máy bạn, không tải lên máy chủ.</p>
      <div className="grid g2">
        <div className="card">
          <h2>📘 Trình bày tiểu luận, khóa luận</h2>
          <p className="muted">
            Chỉnh lề, font, giãn dòng, tiêu đề chương/mục, đánh số trang 3 phần (bìa, phần đầu, nội dung), tự đặt tên bảng/hình còn thiếu.
          </p>
          <Link className="btn primary" href="/cong-cu/tieu-luan">Bắt đầu</Link>
        </div>
        <div className="card">
          <h2>📄 Văn bản hành chính</h2>
          <p className="muted">Trình bày công văn, tờ trình, biên bản theo thể thức. Đang được làm.</p>
          <Link className="btn" href="/cong-cu/van-ban">Xem</Link>
        </div>
      </div>
    </>
  );
}
