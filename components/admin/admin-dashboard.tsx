"use client";

import Link from "next/link";
import { canSeeAdminNavItem } from "@/lib/admin/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus } from "lucide-react";

import { loadAdminDashboardData } from "@/lib/admin/admin-api";
import { computeMetrics, ordersCsv } from "@/lib/admin/dashboard/metrics";
import type { AdminDashboardData, AdminProfile, Order } from "@/lib/admin/types";
import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";
import { Board } from "@/components/admin/dashboard/board";
import { RenderCard, type CardContext } from "@/components/admin/dashboard/cards";
import { FeatureMenu } from "@/components/admin/dashboard/feature-menu";
import { OrderSheet } from "@/components/admin/dashboard/order-sheet";
import { Button } from "@/components/ui/button";

// The Super Admin command center: a customizable dashboard (cards you can
// move, resize, hide and add) inside the shared admin shell. The shell owns
// the sidebar, top bar, theme and access check; this owns the data and cards.

export function AdminDashboard() {
  return <PipelineShell crumb={["Dashboard"]}>{(profile) => <CommandCenter profile={profile} />}</PipelineShell>;
}

function CommandCenter({ profile }: { profile: AdminProfile }) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [allFeatures, setAllFeatures] = useState(false);

  useEffect(() => {
    let alive = true;
    loadAdminDashboardData().then((next) => alive && setData(next));
    return () => {
      alive = false;
    };
  }, []);

  const refresh = useCallback(async (openOrderId?: string) => {
    const next = await loadAdminDashboardData();
    setData(next);
    if (openOrderId) setSelectedOrder(next.orders.find((order) => order.id === openOrderId) ?? null);
  }, []);

  const metrics = useMemo(() => computeMetrics(data), [data]);

  const exportOrders = useCallback(() => {
    const blob = new Blob([ordersCsv(metrics.orders)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ctrlp-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [metrics.orders]);

  const ctx: CardContext = {
    data,
    m: metrics,
    userId: profile.id,
    openOrder: setSelectedOrder,
    openAllFeatures: () => setAllFeatures(true),
    exportOrders,
  };

  return (
    <>
      <Board
        userId={profile.id}
        role={profile.role}
        title={<h1 className="text-[25px] font-semibold tracking-tight">{profile.role === "super_admin" ? "Super Admin command center" : "Command center"}</h1>}
        description={(edit) => edit
          ? "Drag cards and sections, resize them from the corner, switch rows and grids, hide or remove them. Changes save as you go."
          : data ? "Network-wide view of orders, production, file review, payments, messages, and revenue." : "Loading live data…"}
        actions={
          // Orders (and their totals, in the export) are office staff's.
          canSeeAdminNavItem(profile.role, "/admin/orders") ? (
            <>
              <Button asChild><Link href="/admin/orders"><Plus className="h-4 w-4" /> New order</Link></Button>
              <Button variant="outline" onClick={exportOrders} disabled={!metrics.orders.length}><Download className="h-4 w-4" /> Export</Button>
            </>
          ) : undefined
        }
        renderCard={(card) => <RenderCard card={card} ctx={ctx} />}
      >
        <FeatureMenu open={allFeatures} onOpenChange={setAllFeatures} role={profile.role} />
      </Board>

      <OrderSheet
        data={data}
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        onOpenChange={(open) => !open && setSelectedOrder(null)}
        onRefresh={refresh}
      />
    </>
  );
}
