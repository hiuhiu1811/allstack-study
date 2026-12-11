// Thông báo của phần Nhóm (gọi từ web sau khi thao tác, kèm đăng nhập):
// - type "invite": gửi email mời vào nhóm cho người được mời bằng email.
// - type "chot":   báo cho mọi thành viên khi trưởng nhóm chốt giờ họp (email/Telegram theo cài đặt của từng người).
import { memberName, slotLabel, type Poll } from "@/lib/groups.ts";
import { mailConfigured, sendEmail } from "@/lib/mailer.ts";
import { sendReminder } from "@/lib/notify.ts";
import { callerFrom, siteOrigin } from "@/lib/server-auth.ts";
import { admin, adminConfigured } from "@/lib/supabase-admin.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  if (!adminConfigured()) return Response.json({ message: "(Máy chủ chưa cấu hình gửi thông báo.)" });
  const who = await callerFrom(req);
  if (!who) return bad("Chưa đăng nhập.", 401);
  const body = (await req.json().catch(() => ({}))) as { type?: string; id?: string };
  if (!body.id || !/^[0-9a-f-]{36}$/i.test(body.id)) return bad("Thiếu mã.");
  const sb = admin();

  if (body.type === "invite") {
    const { data: inv } = await sb.from("group_invites").select("id,group_id,code,email,created_by").eq("id", body.id).maybeSingle();
    if (!inv || inv.created_by !== who.id || !inv.email) return bad("Không thấy lời mời.", 404);
    if (!mailConfigured()) return Response.json({ message: "(Web chưa cấu hình gửi email, hãy gửi link mời cho bạn ấy.)" });
    const [{ data: g }, { data: me }] = await Promise.all([
      sb.from("groups").select("name").eq("id", inv.group_id).maybeSingle(),
      sb.from("group_members").select("display_name,email").eq("group_id", inv.group_id).eq("user_id", who.id).maybeSingle(),
    ]);
    if (!me) return bad("Bạn không ở trong nhóm này.", 403);
    const link = `${siteOrigin(req)}/nhom/tham-gia/${inv.code}`;
    try {
      await sendEmail(inv.email, `${memberName(me)} mời bạn vào nhóm “${g?.name ?? ""}” trên AllStack`,
        `Chào bạn,\n\n${memberName(me)} mời bạn tham gia nhóm “${g?.name ?? ""}” trên AllStack để cùng phân công việc và chọn giờ họp.\n\n` +
        `Bấm link này rồi đăng nhập bằng đúng email ${inv.email}:\n${link}\n\nLink dùng được 14 ngày.`);
      return Response.json({ message: "Đã gửi email mời." });
    } catch (e) {
      return Response.json({ message: "(Chưa gửi được email: " + (e as Error).message + ")" });
    }
  }

  if (body.type === "chot") {
    const { data: p } = await sb.from("meeting_polls").select("*").eq("id", body.id).maybeSingle();
    const poll = p as Poll | null;
    if (!poll || poll.status !== "closed" || poll.final_slot == null) return bad("Cuộc vote chưa được chốt.");
    const { data: ms } = await sb.from("group_members").select("user_id,role").eq("group_id", poll.group_id);
    const members = (ms ?? []) as { user_id: string; role: string }[];
    if (!members.some((m) => m.user_id === who.id && m.role === "leader")) return bad("Chỉ trưởng nhóm.", 403);
    const { data: g } = await sb.from("groups").select("name").eq("id", poll.group_id).maybeSingle();
    const when = slotLabel(poll.week_start, poll.final_slot, poll.duration_minutes);
    const text = `📅 Nhóm “${g?.name ?? ""}” đã chốt lịch họp\n${poll.title}: ${when}${poll.location ? `\nĐịa điểm: ${poll.location}` : ""}\nBuổi họp đã được thêm vào Lịch AllStack của bạn.`;
    let sent = 0;
    for (const m of members) {
      const claim = await sb.from("reminder_log").insert({ user_id: m.user_id, kind: "poll", ref: `${poll.id}|${poll.final_slot}` }).select("id").maybeSingle();
      if (claim.error || !claim.data) continue; // đã báo giờ này rồi
      const r = await sendReminder(m.user_id, text, { subject: `Lịch họp nhóm ${g?.name ?? ""}: ${when}` });
      if (r.sent) sent++;
      else if (r.attempted) await sb.from("reminder_log").delete().eq("id", claim.data.id);
    }
    return Response.json({ sent, message: sent ? `Đã báo cho ${sent} người qua email/Telegram.` : "" });
  }

  return bad("Không rõ loại thông báo.");
}
