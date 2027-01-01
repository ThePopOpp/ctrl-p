import { AdminCommunications } from "@/components/admin/admin-communications";

export const metadata = {
  title: "Communications | Ctrl+P Admin",
  description: "Calls, texts, contacts, AI voice, email, customer messages and reviews.",
};

export default function Page() {
  return <AdminCommunications />;
}
