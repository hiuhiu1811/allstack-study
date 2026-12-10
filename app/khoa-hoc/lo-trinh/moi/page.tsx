"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { courseStore } from "@/lib/course-store.ts";
import type { Course } from "@/lib/courses.ts";

// Chỗ dành sẵn cho phần 4B: tạo lộ trình học từ một khóa trong Thư viện.
function NewRoadmap() {
  const id = useSearchParams().get("course");
  const [course, setCourse] = useState<Course | null>(null);
  useEffect(() => {
    if (id) courseStore.get(id).then(setCourse).catch(() => setCourse(null));
  }, [id]);
  return (
    <div className="card" style={{ maxWidth: 560, margin: "30px auto", textAlign: "center" }}>
      <h1>Tạo lộ trình học</h1>
      {course && <p>Khóa học gốc: <b>{course.title}</b> (<a href={course.url} target="_blank" rel="noopener noreferrer">mở khóa học ↗</a>)</p>}
      <p className="muted">Phần tạo lộ trình học đang được làm và sẽ có ở bản sau. Khi xong, trang này sẽ điền sẵn khóa học bạn đã chọn.</p>
      <Link className="btn primary" href="/khoa-hoc">Về Thư viện khóa học</Link>
    </div>
  );
}

export default function NewRoadmapPage() {
  return <Suspense fallback={<div className="center">Đang tải…</div>}><NewRoadmap /></Suspense>;
}
