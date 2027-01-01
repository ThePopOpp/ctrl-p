import { redirect } from "next/navigation";

import { communicationsTabRedirect } from "@/lib/admin/navigation";

// Reviews is a tab of Communications now. Old links and bookmarks land on
// that tab with the rest of their query (filters, search) kept.
export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<never> {
  redirect(communicationsTabRedirect("reviews", await searchParams));
}
