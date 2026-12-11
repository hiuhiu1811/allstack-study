"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGroup } from "@/components/GroupContext.tsx";
import { addDays, pad, WEEKDAY_SHORT, ymd } from "@/lib/dates.ts";
import { groups, type VoteChange } from "@/lib/group-store.ts";
import {
  busySlots, heat, memberName, mondayOf, rankWindows, slotLabel, slotOf, slotsNeeded,
  type BusyRange, type Poll, type Vote, type VoteLevel,
} from "@/lib/groups.ts";
import { zonedToIso } from "@/lib/tz.ts";

type Pen = VoteLevel | "erase";
const PEN_LABEL: Record<Pen, string> = { free: "🟩 Rảnh", maybe: "🟨 Có thể", erase: "⬜ Tẩy" };
const DURATIONS: [number, string][] = [[30, "30 phút"], [60, "1 tiếng"], [90, "1 tiếng 30"], [120, "2 tiếng"], [180, "3 tiếng"]];

export default function MeetingPage() {
  return <Suspense><Meetings /></Suspense>;
}

function Meetings() {
  const { group } = useGroup();
  const router = useRouter();
  const params = useSearchParams();
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");
  const selId = params.get("p");

  const load = useCallback(async () => {
    try {
      setPolls(await groups.listPolls(group.id));
    } catch (e) {
      setErr("Chưa tải được lịch họp: " + (e as Error).message);
      setPolls([]);
    }
  }, [group.id]);
  useEffect(() => { load(); }, [load]);

  const sel = polls?.find((p) => p.id === selId) ?? polls?.find((p) => p.status === "open") ?? polls?.[0] ?? null;
  const pick = (id: string) => router.replace(`/nhom/${group.id}/lich-hop?p=${id}`);

  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        {polls?.map((p) => (
          <button key={p.id} className={"btn sm" + (sel?.id === p.id && !creating ? " on" : "")} onClick={() => { setCreating(false); pick(p.id); }}>
            {p.status === "closed" ? "📅" : "🗳"} {p.title} · tuần {p.week_start.slice(8)}/{p.week_start.slice(5, 7)}
          </button>
        ))}
        <button className="btn sm primary" onClick={() => setCreating(true)}>+ Tạo cuộc vote giờ họp</button>
      </div>
      {err && <div className="err">{err}</div>}
      {creating || (polls && polls.length === 0)
        ? <CreatePoll onDone={async (p) => { setCreating(false); await load(); if (p) pick(p.id); }} canCancel={!!polls?.length} />
        : sel && <PollView key={sel.id} poll={sel} onChanged={load} />}
    </>
  );
}

function CreatePoll({ onDone, canCancel }: { onDone: (p: Poll | null) => void; canCancel: boolean }) {
  const { group } = useGroup();
  const thisWeek = mondayOf(ymd(new Date()));
  const [f, setF] = useState({ title: "Họp nhóm", week: addDays(thisWeek, 7), start: 7, end: 22, duration: 60, location: "" });
  const [err, setErr] = useState("");
  const weeks = [0, 7, 14, 21].map((n) => addDays(thisWeek, n));
  const fmt = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.start >= f.end) return setErr("Giờ bắt đầu phải trước giờ kết thúc.");
    try {
      const p = await groups.createPoll({
        group_id: group.id, title: f.title.trim() || "Họp nhóm", week_start: f.week,
        day_start: f.start, day_end: f.end, duration_minutes: f.duration, location: f.location.trim(),
      });
      onDone(p);
    } catch (x) {
      setErr("Chưa tạo được: " + (x as Error).message);
    }
  };
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h2>Tạo cuộc vote giờ họp</h2>
      {err && <div className="err">{err}</div>}
      <form onSubmit={submit}>
        <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: 8, alignItems: "center" }}>
          <label>Tên buổi họp</label><input value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <label>Tuần</label>
          <select value={f.week} onChange={(e) => setF({ ...f, week: e.target.value })}>
            {weeks.map((w, i) => <option key={w} value={w}>{["Tuần này", "Tuần sau", "2 tuần nữa", "3 tuần nữa"][i]} ({fmt(w)} – {fmt(addDays(w, 6))})</option>)}
          </select>
          <label>Khung giờ hiện</label>
          <span className="row">
            <select value={f.start} onChange={(e) => setF({ ...f, start: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}h</option>)}</select>
            đến
            <select value={f.end} onChange={(e) => setF({ ...f, end: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{h + 1}h</option>)}</select>
          </span>
          <label>Họp trong</label>
          <select value={f.duration} onChange={(e) => setF({ ...f, duration: +e.target.value })}>{DURATIONS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select>
          <label>Địa điểm</label><input value={f.location} placeholder="VD: Thư viện tầng 3, Google Meet…" onChange={(e) => setF({ ...f, location: e.target.value })} />
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary">Tạo và bắt đầu vote</button>
          {canCancel && <button type="button" className="btn" onClick={() => onDone(null)}>Hủy</button>}
        </div>
      </form>
    </div>
  );
}

function PollView({ poll: initial, onChanged }: { poll: Poll; onChanged: () => void }) {
  const { group, members, me, leader } = useGroup();
  const [poll, setPoll] = useState(initial);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [mine, setMine] = useState<Map<number, VoteLevel>>(new Map());
  const [busy, setBusy] = useState<BusyRange[]>([]);
  const [pen, setPen] = useState<Pen>("free");
  const [all, setAll] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pending = useRef(new Map<number, VoteLevel | null>());
  const painting = useRef(false);
  const touchStart = useRef<number | null>(null);

  const reload = useCallback(async () => {
    try {
      const [v, p] = await Promise.all([groups.votes(poll.id), groups.getPoll(poll.id)]);
      setVotes(v);
      if (p) setPoll(p);
      if (!pending.current.size && !painting.current) setMine(new Map(v.filter((x) => x.user_id === me.id).map((x) => [x.slot, x.level])));
    } catch (e) {
      setMsg({ ok: false, text: "Chưa tải được phiếu vote: " + (e as Error).message });
    }
  }, [poll.id, me.id]);

  useEffect(() => {
    reload();
    const from = zonedToIso(poll.week_start, null, poll.tz);
    const to = zonedToIso(addDays(poll.week_start, 7), null, poll.tz);
    groups.busy(group.id, from, to).then(setBusy).catch(() => setBusy([]));
    return groups.subscribeVotes(poll.id, () => reload());
  }, [poll.id, poll.week_start, poll.tz, group.id, reload]);

  const flush = useCallback(async () => {
    if (!pending.current.size) return;
    const changes: VoteChange[] = [...pending.current].map(([slot, level]) => ({ slot, level }));
    pending.current.clear();
    try {
      await groups.saveVotes(poll.id, changes);
    } catch (e) {
      setMsg({ ok: false, text: "Chưa lưu được phiếu: " + (e as Error).message });
    }
    reload();
  }, [poll.id, reload]);

  const apply = (slot: number) => {
    const level = pen === "erase" ? null : pen;
    if ((mine.get(slot) ?? null) === level) return;
    pending.current.set(slot, level);
    setMine((m) => {
      const n = new Map(m);
      if (level) n.set(slot, level); else n.delete(slot);
      return n;
    });
  };

  useEffect(() => {
    const up = () => { if (painting.current) { painting.current = false; flush(); } };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [flush]);

  const slotAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest("[data-slot]") as HTMLElement | null;
    return el ? Number(el.dataset.slot) : null;
  };
  const open = poll.status === "open";
  const canPaint = open && !all;

  // Phiếu của tôi lấy theo bản đang sửa trên máy để bảng tổng hợp đổi ngay khi quét
  const combined = useMemo(() => [
    ...votes.filter((v) => v.user_id !== me.id),
    ...[...mine].map(([slot, level]) => ({ poll_id: poll.id, user_id: me.id, slot, level })),
  ], [votes, mine, me.id, poll.id]);
  const busyMap = useMemo(() => busySlots(busy, poll.week_start, poll.tz), [busy, poll.week_start, poll.tz]);
  const ids = members.map((m) => m.user_id);
  const ranked = useMemo(() => rankWindows(poll, combined, ids, busyMap, 8), [poll, combined, ids.join(), busyMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => heat(combined), [combined]);
  const voted = new Set(combined.map((v) => v.user_id));
  const byId = new Map(members.map((m) => [m.user_id, m]));
  const names = (us: string[]) => us.map((u) => memberName(byId.get(u)) + (u === me.id ? " (bạn)" : "")).join(", ");
  const myBusy = busyMap.get(me.id) ?? new Set<number>();
  const len = slotsNeeded(poll.duration_minutes);
  const inWin = (start: number | null, s: number) => start !== null && s >= start && s < start + len;

  const finalize = async (start: number) => {
    if (!confirm(`Chốt buổi họp vào ${slotLabel(poll.week_start, start, poll.duration_minutes)}? Buổi họp sẽ vào Lịch của mọi thành viên.`)) return;
    try {
      const n = await groups.finalize(poll, start);
      const note = await groups.notify("chot", poll.id);
      setMsg({ ok: true, text: `Đã chốt và ghi vào lịch của ${n} thành viên. ${note}` });
      await reload();
      onChanged();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const hours = Array.from({ length: poll.day_end - poll.day_start }, (_, i) => poll.day_start + i);
  const date = (d: number) => { const x = addDays(poll.week_start, d); return `${x.slice(8)}/${x.slice(5, 7)}`; };

  return (
    <>
      {msg && <div className={msg.ok ? "ok" : "err"}>{msg.text}</div>}
      {!open && poll.final_slot != null && (
        <div className="ok" style={{ fontSize: 14 }}>
          📅 Đã chốt: <b>{poll.title}</b> vào <b>{slotLabel(poll.week_start, poll.final_slot, poll.duration_minutes)}</b>{poll.location && ` tại ${poll.location}`}. Buổi họp đã nằm trong Lịch của mọi thành viên.
          {leader && <button className="btn sm" style={{ marginLeft: 8 }} onClick={async () => { await groups.reopenPoll(poll.id); await reload(); }}>Mở lại vote</button>}
        </div>
      )}
      <div className="vote-wrap">
        <div className="card" style={{ padding: 10 }}>
          <div className="row" style={{ marginBottom: 8 }}>
            {!all && open && (Object.keys(PEN_LABEL) as Pen[]).map((p) => (
              <button key={p} className={"btn sm" + (pen === p ? " on" : "")} onClick={() => setPen(p)}>{PEN_LABEL[p]}</button>
            ))}
            <span className="spacer" />
            <button className={"btn sm" + (all ? " on" : "")} onClick={() => setAll(!all)}>{all ? "← Phiếu của tôi" : "👥 Xem cả nhóm"}</button>
          </div>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
            {all ? "Ô càng đậm càng nhiều người rảnh (số = người Rảnh/Có thể)."
              : open ? "Chọn bút rồi nhấn giữ và kéo chuột để quét nhiều ô. Điện thoại: chạm từng ô. Ô xám sọc là giờ bạn đã có lịch, vẫn quét đè được."
              : "Cuộc vote đã đóng."}
          </div>
          <div className={"vg" + (canPaint ? " paint" : "")}
            onPointerDown={(e) => {
              if (!canPaint) return;
              const s = slotAt(e.clientX, e.clientY);
              if (s === null) return;
              if (e.pointerType === "touch") { touchStart.current = s; return; }
              e.preventDefault();
              painting.current = true;
              apply(s);
            }}
            onPointerMove={(e) => {
              if (!painting.current) return;
              const s = slotAt(e.clientX, e.clientY);
              if (s !== null) apply(s);
            }}
            onPointerUp={(e) => {
              if (e.pointerType !== "touch" || touchStart.current === null) return;
              const s = slotAt(e.clientX, e.clientY);
              if (s === touchStart.current) { apply(s); setTimeout(flush, 0); }
              touchStart.current = null;
            }}>
            <div className="vh" />
            {WEEKDAY_SHORT.map((w, d) => <div key={w} className="vh">{w}<br /><span style={{ fontWeight: 400 }}>{date(d)}</span></div>)}
            {hours.map((h) => (
              <div key={h} style={{ display: "contents" }}>
                <div className="vt">{pad(h)}:00</div>
                {WEEKDAY_SHORT.map((_, d) => {
                  const s = slotOf(d, h);
                  const fin = poll.final_slot != null && !open && inWin(poll.final_slot, s);
                  const hl = inWin(hover, s) ? " hl" : "";
                  if (all) {
                    const c = counts.get(s);
                    const a = c ? (c.free + c.maybe * 0.5) / Math.max(1, members.length) : 0;
                    return (
                      <div key={s} data-slot={s} className={"vc" + (fin ? " final" : "") + hl}
                        style={{ background: a ? `rgba(31,157,85,${0.12 + a * 0.78})` : undefined, color: a > 0.55 ? "#fff" : "var(--ink)" }}
                        title={c ? `${c.free} Rảnh, ${c.maybe} Có thể` : "Chưa ai rảnh"}>
                        {c ? `${c.free}${c.maybe ? "+" + c.maybe : ""}` : ""}
                      </div>
                    );
                  }
                  const lv = mine.get(s);
                  const cls = lv ?? (myBusy.has(s) ? "busy" : "");
                  return (
                    <div key={s} data-slot={s} className={"vc " + cls + (fin ? " final" : "") + hl}>
                      {lv === "free" ? "Rảnh" : lv === "maybe" ? "Có thể" : myBusy.has(s) ? "Bận (lịch)" : ""}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <aside className="card side">
          <h2 style={{ marginBottom: 4 }}>Khung giờ hợp nhất</h2>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
            Họp {poll.duration_minutes} phút{poll.location && ` · ${poll.location}`} · {voted.size}/{members.length} người đã vote · tự cập nhật khi có người vote
          </div>
          {ranked.length === 0 && <div className="muted">Chưa có ai vote. Hãy quét các ô bạn rảnh ở lưới bên cạnh.</div>}
          <ol className="rank">
            {ranked.map((w) => (
              <li key={w.start} onMouseEnter={() => setHover(w.start)} onMouseLeave={() => setHover(null)} className={poll.final_slot === w.start && !open ? "chosen" : ""}>
                <div className="row">
                  <b style={{ flex: 1 }}>{slotLabel(poll.week_start, w.start, poll.duration_minutes)}</b>
                  {leader && <button className="btn sm primary" onClick={() => finalize(w.start)}>Chốt</button>}
                </div>
                <div style={{ fontSize: 12.5 }}>
                  <span style={{ color: "var(--green)" }}>✅ {w.free.length} Rảnh</span>
                  {w.maybe.length > 0 && <span style={{ color: "var(--orange)" }}> · 🤔 {w.maybe.length} Có thể</span>}
                </div>
                {w.free.length > 0 && <div className="muted" style={{ fontSize: 12 }}>Rảnh: {names(w.free)}</div>}
                {w.maybe.length > 0 && <div className="muted" style={{ fontSize: 12 }}>Có thể: {names(w.maybe)}</div>}
                {w.busy.length > 0 && <div style={{ fontSize: 12, color: "var(--red)" }}>Còn bận: {names(w.busy)}</div>}
                {w.noVote.length > 0 && <div className="muted" style={{ fontSize: 12 }}>Chưa vote: {names(w.noVote)}</div>}
              </li>
            ))}
          </ol>
          {!leader && <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Trưởng nhóm sẽ bấm Chốt một khung giờ; buổi họp tự vào Lịch của bạn.</div>}
          {leader && (
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn sm danger" onClick={async () => { if (confirm("Xóa cuộc vote này?")) { await groups.deletePoll(poll.id); onChanged(); } }}>Xóa cuộc vote</button>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
