// Phía trình duyệt của phần Drive nhóm: gọi /api/drive và mở Google Picker.

import type { ContribData, DocKind, FolderKey, GroupFile } from "./drive.ts";
import { supabase } from "./supabase.ts";

export class DriveCallError extends Error {
  constructor(message: string, public reconnect = false) {
    super(message);
  }
}

async function call<T>(path: string, body: object): Promise<T> {
  if (!supabase) throw new DriveCallError("Chế độ thử chưa kết nối được Google Drive. Hãy cài Supabase và đăng nhập.");
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string; reconnect?: boolean };
  if (!res.ok) throw new DriveCallError(json.error ?? `Lỗi ${res.status}`, !!json.reconnect);
  return json;
}

export interface DriveState {
  configured: boolean;
  missing: string[];
  access: string[];
  pickerReady: boolean;
  me: { connected: boolean; email: string };
  drive: { owner_id: string; folder_id: string; folder_name: string; link: string; subfolders: Partial<Record<FolderKey, string>> } | null;
  files: GroupFile[];
}

export const drive = {
  state: (groupId: string) => call<DriveState>("/api/drive", { action: "state", groupId }),
  /** Mở trang đồng ý của Google; quay về trang `back` sau khi xong. */
  async connect(back: string) {
    const { url } = await call<{ url: string }>("/api/drive/ket-noi", { back });
    window.location.href = url;
  },
  disconnect: () => call<{ ok: boolean }>("/api/drive", { action: "disconnect" }),
  createFolder: (groupId: string) => call<{ link?: string; granted: number; errors: string[] }>("/api/drive", { action: "create-folder", groupId }),
  createDoc: (groupId: string, kind: DocKind, name: string, folder: FolderKey) =>
    call<{ file: GroupFile }>("/api/drive", { action: "create-doc", groupId, kind, name, folder }),
  addFiles: (groupId: string, ids: string[]) => call<{ added: GroupFile[]; errors: string[] }>("/api/drive", { action: "add-files", groupId, ids }),
  removeFile: (groupId: string, id: string) => call<{ ok: boolean }>("/api/drive", { action: "remove-file", groupId, id }),
  sync: (groupId: string) => call<{ granted: number; revoked: number; errors: string[] }>("/api/drive", { action: "sync", groupId }),
  contrib: (groupId: string, force = false) =>
    call<{ data: ContribData | null; refreshed_at: string | null; fresh: boolean; note?: string }>("/api/drive", { action: "contrib", groupId, force }),
};

// ---------------- Google Picker ----------------
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { gapi?: any; google?: any }
}

let pickerLoad: Promise<void> | null = null;
function loadPicker(): Promise<void> {
  pickerLoad ??= new Promise((resolve, reject) => {
    const ready = () => window.gapi.load("picker", { callback: resolve, onerror: () => reject(new Error("Không tải được Google Picker.")) });
    if (window.gapi) return ready();
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = ready;
    s.onerror = () => { pickerLoad = null; reject(new Error("Không tải được Google Picker (kiểm tra mạng).")); };
    document.head.appendChild(s);
  });
  return pickerLoad;
}

/** Mở hộp chọn file của Google Drive, trả về mã các file đã chọn (rỗng nếu bấm Hủy). */
export async function pickFiles(folderId?: string): Promise<string[]> {
  const { token, appId, apiKey } = await call<{ token: string; appId: string; apiKey: string }>("/api/drive", { action: "picker-token" });
  if (!apiKey) throw new DriveCallError("Web chưa có NEXT_PUBLIC_GOOGLE_API_KEY nên chưa mở được hộp chọn file Drive.");
  await loadPicker();
  const g = window.google.picker;
  return new Promise((resolve) => {
    const all = new g.DocsView(g.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false);
    const builder = new g.PickerBuilder()
      .setTitle("Chọn file để thêm vào nhóm")
      .setLocale("vi")
      .setOAuthToken(token)
      .setDeveloperKey(apiKey)
      .setAppId(appId)
      .enableFeature(g.Feature.MULTISELECT_ENABLED)
      .addView(all);
    if (folderId) builder.addView(new g.DocsView(g.ViewId.DOCS).setParent(folderId).setIncludeFolders(true));
    builder.setCallback((d: any) => {
      if (d[g.Response.ACTION] === g.Action.PICKED) resolve((d[g.Response.DOCUMENTS] ?? []).map((x: any) => x[g.Document.ID]));
      else if (d[g.Response.ACTION] === g.Action.CANCEL) resolve([]);
    });
    builder.build().setVisible(true);
  });
}
