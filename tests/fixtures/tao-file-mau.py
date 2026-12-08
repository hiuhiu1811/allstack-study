# Tạo các file .docx mẫu "lộn xộn" cho test. Chạy: python3 tests/fixtures/tao-file-mau.py (cần: pip install python-docx)
import base64, io, os
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_BREAK

HERE = os.path.dirname(os.path.abspath(__file__))
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")

def para(doc, text, font="Arial", size=11):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.font.name = font
    r.font.size = Pt(size)
    return p

def page_break(doc):
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)

def lon_xon():
    d = Document()
    para(d, "TRƯỜNG ĐẠI HỌC MẪU", size=14)
    para(d, "")
    para(d, "")
    para(d, "TIỂU LUẬN MÔN HỌC", size=20)
    page_break(d)
    para(d, "LỜI CẢM ƠN", size=16)
    para(d, "Em xin   chân thành  cảm ơn thầy cô.  ")
    page_break(d)
    para(d, "MỤC LỤC")
    para(d, "1.1 Giới thiệu ........ 5")
    page_break(d)
    para(d, "CHƯƠNG 1")
    para(d, "TỔNG QUAN")
    para(d, "1.1 Giới thiệu", font="Calibri", size=12)
    para(d, "  Đây là   đoạn văn có  nhiều khoảng trắng thừa.")
    para(d, "")
    para(d, "")
    para(d, "")
    para(d, "Đoạn sau ba dòng trống.")
    para(d, "1.1.1 Khái niệm")
    t = d.add_table(rows=2, cols=3)
    for i, h in enumerate(["STT", "Họ tên", "Điểm"]):
        t.cell(0, i).text = h
    t.cell(1, 0).text = "1"; t.cell(1, 1).text = "An"; t.cell(1, 2).text = "9"
    para(d, "1.2 Phương pháp")
    d.add_paragraph().add_run().add_picture(io.BytesIO(PNG), width=Pt(100))
    para(d, "Bảng 2.1 cho thấy kết quả tăng mạnh")
    page_break(d)
    para(d, "CHƯƠNG 2: KẾT QUẢ")
    t2 = d.add_table(rows=2, cols=2)
    t2.cell(0, 0).text = "Năm"; t2.cell(0, 1).text = "Doanh thu"
    para(d, "Bảng 1. Số liệu khảo sát")
    para(d, "KẾT LUẬN")
    para(d, "Kết luận ngắn.")
    d.save(os.path.join(HERE, "lon-xon.docx"))

def heading_style():
    d = Document()
    d.add_heading("Giới thiệu chung", 1)
    d.add_heading("Mục tiêu", 2)
    para(d, "Nội dung có  hai khoảng trắng.")
    d.add_heading("Kết quả", 1)
    para(d, "Thêm nội dung.")
    d.save(os.path.join(HERE, "tieu-de-style.docx"))

lon_xon()
heading_style()
print("ok")
