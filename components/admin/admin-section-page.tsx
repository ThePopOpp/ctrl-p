"use client";

import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { Search } from "lucide-react";

import { getCurrentAdminProfile, loadAdminDashboardData } from "@/lib/admin/admin-api";
import { adminSectionConfigs } from "@/lib/admin/section-configs";
import type { AdminDashboardData } from "@/lib/admin/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { AdminShell } from "@/components/admin/shell/admin-shell";
import { StatCards } from "@/components/admin/shell/stat-cards";

export function AdminSectionPage({ section }: { section: keyof typeof adminSectionConfigs }) {
  const config = adminSectionConfigs[section];
  const pathname = usePathname();
  const [authState, setAuthState] = useState<"checking" | "allowed" | "denied">("checking");
  const [data, setData] = useState<AdminDashboardData | null>(null);

  useEffect(() => {
    async function boot() {
      const profile = await getCurrentAdminProfile();
      if (!profile && process.env.NEXT_PUBLIC_SUPABASE_URL) {
        setAuthState("denied");
        return;
      }

      setAuthState("allowed");
      setData(await loadAdminDashboardData());
    }

    boot();
  }, []);

  const stats = data ? config.stats(data) : [];

  return (
    <AdminShell crumb={[config.eyebrow || config.title]} search={<div className="relative hidden w-[260px] md:block xl:w-[380px]"><Search className="absolute left-3 top-2 h-4 w-4 text-muted-foreground" /><Input className="h-8 rounded-lg pl-9 text-xs" placeholder={config.searchPlaceholder} /></div>}>
      {() => (
        <>
          {authState === "checking" && <Card><CardContent className="p-5 text-sm text-muted-foreground">Checking admin access...</CardContent></Card>}
          {authState === "denied" && (
            <Card className="border-red-500/30">
              <CardContent className="p-5">
                <div className="font-semibold text-red-600 dark:text-red-300">Admin access required</div>
                <p className="mt-2 text-sm text-muted-foreground">Sign in with an active staff or admin account before opening this admin section.</p>
                <Button className="mt-4" asChild><a href={`/login?redirect=${pathname}`}>Go to login</a></Button>
              </CardContent>
            </Card>
          )}
          {authState === "allowed" && (
            <>
              <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <h1 className="text-[25px] font-semibold tracking-tight">{config.title}</h1>
                  <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">{config.description}</p>
                </div>
                <div className="flex gap-2">
                  <Button>{config.primaryAction}</Button>
                  <Button variant="outline">{config.secondaryAction}</Button>
                </div>
              </div>

              <StatCards pageKey={section} gridClassName="md:grid-cols-2 xl:grid-cols-5" items={stats.map((stat) => ({ label: stat.label, value: stat.value, hint: stat.hint }))} />

              <section className="grid gap-4 xl:grid-cols-3">
                {config.panels.map((panel) => (
                  <WorkflowCard key={panel.title} title={panel.title} description={panel.description}>
                    {panel.items.map((item) => (
                      <div key={item} className="rounded-lg border bg-background/35 px-3 py-2 text-sm">{item}</div>
                    ))}
                  </WorkflowCard>
                ))}
              </section>
            </>
          )}
        </>
      )}
    </AdminShell>
  );
}

function WorkflowCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  );
}
