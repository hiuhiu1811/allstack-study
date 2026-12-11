"use client";

// Dữ liệu chung cho các trang con của một nhóm (/nhom/[id]/...): nhóm, thành viên, tôi là ai, có phải trưởng nhóm.
import Link from "next/link";
import { useParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { groups, type Me } from "@/lib/group-store.ts";
import type { Group, Member } from "@/lib/groups.ts";

interface GroupState {
  group: Group;
  members: Member[];
  me: Me;
  leader: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<GroupState | null>(null);

export function GroupProvider({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<Omit<GroupState, "reload"> | null>(null);
  const [err, setErr] = useState("");

  const reload = useCallback(async () => {
    try {
      const [group, members, me] = await Promise.all([groups.getGroup(id), groups.members(id), groups.me()]);
      if (!group) {
        setErr("Không thấy nhóm này, hoặc bạn không còn là thành viên.");
        return;
      }
      const leader = members.some((m) => m.user_id === me.id && m.role === "leader");
      setState({ group, members, me, leader });
      setErr("");
    } catch (e) {
      setErr("Chưa tải được nhóm: " + (e as Error).message);
    }
  }, [id]);
  useEffect(() => { reload(); }, [reload]);

  if (err) return <div className="card" style={{ maxWidth: 520, margin: "30px auto", textAlign: "center" }}><div className="err">{err}</div><Link className="btn" href="/nhom">Về Nhóm của tôi</Link></div>;
  if (!state) return <div className="center">Đang tải nhóm…</div>;
  return (
    <Ctx.Provider value={{ ...state, reload }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <h1 style={{ margin: 0 }}>{state.group.name}</h1>
        <span className="tag">{state.members.length} thành viên</span>
        {state.leader && <span className="tag t-hop">Bạn là trưởng nhóm</span>}
      </div>
      {children}
    </Ctx.Provider>
  );
}

export function useGroup(): GroupState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useGroup cần nằm trong GroupProvider");
  return v;
}
