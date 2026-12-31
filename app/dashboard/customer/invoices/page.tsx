import { redirect } from "next/navigation";

// Invoices moved into Payments; keep old links working.
export default function Page() {
  redirect("/dashboard/customer/payments");
}
