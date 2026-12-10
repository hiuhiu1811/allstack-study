import type { ReactNode } from "react";
import { GroupProvider } from "@/components/GroupContext.tsx";

export default function GroupLayout({ children }: { children: ReactNode }) {
  return <GroupProvider>{children}</GroupProvider>;
}
