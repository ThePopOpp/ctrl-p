"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeDollarSign,
  CalendarClock,
  CalendarDays,
  CircleAlert,
  Download,
  ExternalLink,
  GitBranchPlus,
  Percent,
  Plus,
  RefreshCw,
  Settings2,
  Trophy,
  TrendingUp,
  UserRound,
  Zap,
} from "lucide-react";

import {
  CollectionView,
  joinAddress,
  type CollectionAction,
  type CollectionColumn,
  type CollectionFilter,
  type CollectionMessage,
  type CollectionStat,
} from "@/components/admin/collection/collection-view";
import { IconTile } from "@/components/admin/collection/kit";
import { exportCsv, loadUserAddresses, runEach } from "@/components/admin/orders/collection-helpers";
import { OpportunityCreateDialog } from "@/components/admin/pipeline/opportunity-create-dialog";
import { PipelineShell } from "@/components/admin/pipeline/pipeline-shell";
import { FieldRow, SelectField, StageBadge, fmtDate, staffName, usd } from "@/components/admin/pipeline/pipeline-ui";
import { StageConfigDialog } from "@/components/admin/pipeline/stage-config-dialog";
import { useStageTransition, type TransitionTarget } from "@/components/admin/pipeline/transition-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { adminApi } from "@/lib/admin/tools/client";
import { errorMessage, pipelineRequest } from "@/lib/pipeline/client";
import { computePipelineStats, isOverdue, periodFor, type PeriodKey, type PipelineStats } from "@/lib/pipeline/forecast";
import { stageProbability } from "@/lib/pipeline/guidance";
import { ACTIVE_STAGES, SERVICE_CATEGORIES, STAGE_META, STAGE_ORDER, isActiveStage, serviceLabel, type PipelineStage } from "@/lib/pipeline/stages";
import { transitionNeedsInput } from "@/lib/pipeline/transition";
import type { OpportunityListRow, PipelineAccess, StaffMember, StageConfigMap } from "@/lib/pipeline/types";
import { cn } from "@/lib/utils";

// Admin -> Pipeline. One CollectionView: the stage board (drag a card to
// another stage; stage rules and required details go through the shared
// transition dialog), plus list, table, cards, calendar and a map of the
// linked prospect's or customer's address. The date-range and reporting-period
// controls above the list narrow the rows before search and chips apply.

type DateField = "expected_close_date" | "requested_completion_date" | "next_action_due" | "created_at";
const DATE_FIELDS: { key: DateField; label: string }[] = [
  { key: "expected_close_date", label: "Expected close date" },
  { key: "requested_completion_date", label: "Requested completion date" },
  { key: "next_action_due", label: "Next follow-up" },
  { key: "created_at", label: "Created date" },
];

type ListPayload = { opportunities: OpportunityListRow[]; staff: StaffMember[]; stageConfig: StageConfigMap; access: PipelineAccess };
type ProspectLink = { opportunity_id: string | null; address: string | null; city: string | null; state: string | null; zip: string | null; lat: number | null; lng: number | null };
type Place = { lat?: number | null; lng?: number | null; address?: string | null };

const dayOf = (value: string | null) => (value ? value.slice(0, 10) : null);
const needsFollowUp = (row: OpportunityListRow) => isActiveStage(row.stage) && (isOverdue(row.next_action_due) || !row.next_action_due);
const followUpDate = (row: OpportunityListRow) => (row.stage === "on_hold" ? row.hold_follow_up_date : isActiveStage(row.stage) ? row.next_action_due : null);

export function AdminPipeline() {
  return <PipelineShell crumb={["Pipeline"]}>{() => <PipelineBoardPage />}</PipelineShell>;
}

function PipelineBoardPage() {
  const router = useRouter();
  const [data, setData] = useState<ListPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [dateField, setDateField] = useState<DateField>("expected_close_date");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [period, setPeriod] = useState<PeriodKey>("quarter");
  const [createOpen, setCreateOpen] = useState(false);
  const [submissionId, setSubmissionId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [places, setPlaces] = useState<Map<string, Place>>(() => new Map());
  const [message, setMessage] = useState<CollectionMessage | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const payload = await pipelineRequest<ListPayload>("/opportunities");
      setData(payload);
      setLoadError(null);
      void loadPlaces(payload.opportunities).then(setPlaces);
    } catch (error) {
      setLoadError(errorMessage(error, "Could not load the Pipeline."));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const params = new URLSearchParams(window.location.search);
    const fromSubmission = params.get("from_submission");
    if (fromSubmission) {
      setSubmissionId(fromSubmission);
      setCreateOpen(true);
    }
  }, [load]);

  const transition = useStageTransition(async () => {
    await load();
  });

  const rows = useMemo(() => data?.opportunities ?? [], [data]);
  const staff = useMemo(() => data?.staff ?? [], [data]);

  // The date range narrows the rows before CollectionView's search and chips.
  const inRange = useMemo(() => {
    if (!dateFrom && !dateTo) return rows;
    return rows.filter((row) => {
      const date = dayOf(row[dateField]);
      if (dateFrom && (!date || date < dateFrom)) return false;
      if (dateTo && (!date || date > dateTo)) return false;
      return true;
    });
  }, [rows, dateField, dateFrom, dateTo]);

  // Stat tiles all read the same figures for the shown rows: work them out once.
  const statsCache = useRef<{ shown: OpportunityListRow[] | null; period: PeriodKey; stats: PipelineStats | null }>({ shown: null, period, stats: null });
  const statsFor = (shown: OpportunityListRow[]) => {
    const cache = statsCache.current;
    if (cache.shown !== shown || cache.period !== period || !cache.stats) {
      cache.shown = shown;
      cache.period = period;
      cache.stats = computePipelineStats(shown, periodFor(period));
    }
    return cache.stats;
  };

  if (!data) {
    return loadError ? (
      <Card className="border-red-500/30">
        <CardContent className="p-5">
          <div className="font-semibold text-red-600 dark:text-red-300">The Pipeline couldn&apos;t load</div>
          <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
          <Button className="mt-4" variant="outline" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Try again</Button>
        </CardContent>
      </Card>
    ) : (
      <Card><CardContent className="p-5 text-sm text-muted-foreground">Loading the Pipeline…</CardContent></Card>
    );
  }

  const access = data.access;
  const canEdit = Boolean(access.canEdit);
  // Reassigning needs a manager or view-all access (the API enforces the same).
  const canReassign = canEdit && (access.canViewAll || access.canManage);
  const target = (row: OpportunityListRow): TransitionTarget => ({ id: row.id, name: row.name, stage: row.stage });
  const openWorkspace = (id: string) => router.push(`/admin/pipeline/${id}`);
  const clearSubmissionParam = () => {
    setSubmissionId(null);
    if (window.location.search.includes("from_submission")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("from_submission");
      window.history.replaceState(null, "", url.toString());
    }
  };

  /** One card: the shared transition flow (asks for details when a stage needs them). Many: moved in turn. */
  async function moveStage(targets: OpportunityListRow[], to: PipelineStage): Promise<CollectionMessage | undefined> {
    const moving = targets.filter((row) => row.stage !== to);
    if (!moving.length) return { text: `Already in ${STAGE_META[to].label}.` };
    if (moving.length === 1) {
      transition.request(target(moving[0]), to);
      return undefined;
    }
    const asks = moving.find((row) => transitionNeedsInput(row.stage, to));
    if (asks) return { text: `Moving to ${STAGE_META[to].label} asks for details, so move those one at a time.`, error: true };
    try {
      return await runEach(moving, (row) => pipelineRequest(`/opportunities/${row.id}/transition`, { method: "POST", body: { to_stage: to } }), { verb: `Moved to ${STAGE_META[to].label}:`, noun: ["opportunity", "opportunities"], label: (row) => row.name });
    } finally {
      await load();
    }
  }

  async function patchRows(targets: OpportunityListRow[], changes: Record<string, unknown>, verb = "Updated") {
    try {
      return await runEach(targets, (row) => pipelineRequest(`/opportunities/${row.id}`, { method: "PATCH", body: changes }), { verb, noun: ["opportunity", "opportunities"], label: (row) => row.name });
    } finally {
      await load();
    }
  }

  const columns: CollectionColumn<OpportunityListRow>[] = [
    {
      id: "name", label: "Project", className: "min-w-[14rem]", sort: (row) => row.name.toLowerCase(),
      cell: (row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium">{row.is_rush && <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label="Rush" />}<span className="truncate">{row.name}</span></div>
          <div className="text-[11px] text-muted-foreground">{row.opportunity_number}</div>
        </div>
      ),
    },
    { id: "customer", label: "Customer / company", sort: (row) => (row.company || row.contact_name || "").toLowerCase(), cell: (row) => <span className="text-muted-foreground">{row.company || row.contact_name || "—"}</span> },
    { id: "service", label: "Service", sort: (row) => serviceLabel(row.service_category), cell: (row) => <span className="text-muted-foreground">{serviceLabel(row.service_category)}</span> },
    {
      id: "stage", label: "Stage", sort: (row) => STAGE_ORDER.indexOf(row.stage),
      cell: (row) => (canEdit ? (
        // A menu inside the row: keep its clicks from opening the preview.
        <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <StageSelect row={row} disabled={transition.pendingId === row.id} onMove={(to) => transition.request(target(row), to)} />
        </span>
      ) : <StageBadge stage={row.stage} />),
    },
    { id: "value", label: "Value", className: "text-right tabular-nums", sort: (row) => row.value, cell: (row) => usd(row.value) },
    { id: "probability", label: "Prob.", className: "text-right tabular-nums text-muted-foreground", sort: (row) => (isActiveStage(row.stage) ? row.probability : -1), cell: (row) => (isActiveStage(row.stage) ? `${row.probability}%` : "—") },
    { id: "owner", label: "Owner", className: "whitespace-nowrap text-muted-foreground", sort: (row) => staffName(staff, row.owner_id), cell: (row) => staffName(staff, row.owner_id) },
    { id: "close", label: "Expected close", className: "whitespace-nowrap text-muted-foreground", sort: (row) => row.expected_close_date, cell: (row) => fmtDate(row.expected_close_date) },
    { id: "follow_up", label: "Next follow-up", className: "whitespace-nowrap", sort: followUpDate, cell: (row) => <FollowUpText row={row} /> },
  ];

  const today = new Date().toISOString().slice(0, 10);
  const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const filters: CollectionFilter<OpportunityListRow>[] = [
    { id: "mine", label: "Mine", icon: UserRound, test: (row) => row.owner_id === access.actorId },
    { id: "active", label: "Active stages only", test: (row) => isActiveStage(row.stage) },
    { id: "follow-up", label: "Needs follow-up", icon: CircleAlert, test: needsFollowUp },
    { id: "closing-30", label: "Closing in 30 days", icon: CalendarClock, test: (row) => isActiveStage(row.stage) && !!row.expected_close_date && dayOf(row.expected_close_date)! >= today && dayOf(row.expected_close_date)! <= in30 },
    { id: "rush", label: "Rush", icon: Zap, test: (row) => row.is_rush },
    { id: "no-quote", label: "No quote yet", test: (row) => isActiveStage(row.stage) && !row.current_quote },
    ...STAGE_ORDER.map((stage) => ({ id: `stage-${stage}`, label: STAGE_META[stage].label, group: "Stage", test: (row: OpportunityListRow) => row.stage === stage })),
    ...staff.map((member) => ({ id: `owner-${member.id}`, label: member.full_name || member.email || "Staff", group: "Salesperson", test: (row: OpportunityListRow) => row.owner_id === member.id })),
    ...SERVICE_CATEGORIES.map((category) => ({ id: `service-${category.key}`, label: category.label, group: "Service", test: (row: OpportunityListRow) => row.service_category === category.key })),
  ];

  const periodLabel = { month: "this month", quarter: "this quarter", year: "this year", all: "all time" }[period];
  const stats: CollectionStat<OpportunityListRow>[] = [
    { id: "open", label: "Open pipeline", icon: TrendingUp, filter: "active", value: (shown) => usd(statsFor(shown).openValue), hint: (shown) => `${statsFor(shown).openCount} active opportunities` },
    { id: "weighted", label: "Weighted forecast", icon: BadgeDollarSign, value: (shown) => usd(Math.round(statsFor(shown).weightedForecast)), hint: () => "Value × stage probability" },
    { id: "won", label: "Won", icon: Trophy, tone: "good", filter: "stage-closed_won", value: (shown) => usd(statsFor(shown).wonValue), hint: (shown) => `${statsFor(shown).wonCount} closed won ${periodLabel}` },
    { id: "win-rate", label: "Win rate", icon: Percent, value: (shown) => (statsFor(shown).winRate === null ? "—" : `${statsFor(shown).winRate}%`), hint: (shown) => { const s = statsFor(shown); return `Won ÷ (won + lost) ${periodLabel}: ${s.wonCount}/${s.wonCount + s.lostCount}`; } },
    { id: "follow-up", label: "Needs follow-up", icon: CircleAlert, tone: "warn", filter: "follow-up", value: (shown) => shown.filter(needsFollowUp).length, hint: (shown) => { const s = statsFor(shown); return `${s.onHoldCount} on hold (${usd(s.onHoldValue)}) excluded from forecast`; } },
  ];

  // Lane headers show each stage's value and weighted forecast (for the date range above).
  const lanes = STAGE_ORDER.map((stage) => {
    const column = inRange.filter((row) => row.stage === stage);
    const total = column.reduce((sum, row) => sum + row.value, 0);
    const weighted = ACTIVE_STAGES.includes(stage) ? column.reduce((sum, row) => sum + (row.value * row.probability) / 100, 0) : null;
    return {
      id: stage,
      droppable: canEdit,
      label: (
        <span className="flex min-w-0 flex-col gap-1">
          <StageBadge stage={stage} />
          <span className="text-[11px] font-normal text-muted-foreground" title="Weighted forecast (value × probability)">
            {usd(total)}{weighted !== null ? ` · ${usd(Math.round(weighted))} weighted · ${stageProbability(stage, data.stageConfig)}%` : ""}
          </span>
        </span>
      ),
    };
  });

  const ownerOptions = staff.map((member) => ({ value: member.id, label: member.full_name || member.email || "Staff" }));
  const actions: CollectionAction<OpportunityListRow>[] = [
    { label: "Open workspace", icon: ExternalLink, single: true, run: (targets) => openWorkspace(targets[0].id) },
    { label: "Stage", icon: GitBranchPlus, show: () => canEdit, options: STAGE_ORDER.map((stage) => ({ value: stage, label: STAGE_META[stage].label })), pick: (targets, value) => moveStage(targets, value as PipelineStage) },
    { label: "Owner", icon: UserRound, show: () => canReassign, options: ownerOptions, pick: (targets, value) => patchRows(targets, { owner_id: value }, "Reassigned") },
    { label: "Expected close", icon: CalendarDays, show: () => canEdit, when: { submit: "Set close date", mode: "date", onSubmit: (targets, iso) => patchRows(targets, { expected_close_date: iso.slice(0, 10) }) } },
    { label: "Follow-up date", icon: CalendarClock, more: true, show: () => canEdit, when: { submit: "Set follow-up", mode: "date", onSubmit: (targets, iso) => patchRows(targets, { next_action_due: iso.slice(0, 10) }) } },
    { label: "Rush", icon: Zap, more: true, show: () => canEdit, options: [{ value: "on", label: "Mark as rush" }, { value: "off", label: "Not a rush" }], pick: (targets, value) => patchRows(targets, { is_rush: value === "on" }) },
    {
      label: "Export CSV", icon: Download, more: true,
      run: (targets) => exportCsv("pipeline", targets, [
        ["number", (row) => row.opportunity_number], ["project", (row) => row.name], ["stage", (row) => STAGE_META[row.stage].label], ["value", (row) => row.value], ["probability", (row) => row.probability],
        ["service", (row) => serviceLabel(row.service_category)], ["company", (row) => row.company], ["contact", (row) => row.contact_name], ["email", (row) => row.contact_email], ["phone", (row) => row.contact_phone],
        ["owner", (row) => staffName(staff, row.owner_id)], ["expected_close", (row) => row.expected_close_date], ["requested_completion", (row) => row.requested_completion_date], ["next_action", (row) => row.next_action], ["next_action_due", (row) => row.next_action_due],
        ["rush", (row) => (row.is_rush ? "yes" : "")], ["created_at", (row) => row.created_at],
      ], ["opportunity", "opportunities"]),
    },
  ];

  const filteredByDate = Boolean(dateFrom || dateTo);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[25px] font-semibold tracking-tight">Sales pipeline</h1>
          <p className="mt-1 max-w-3xl text-sm leading-5 text-muted-foreground">
            Potential print, signage, apparel, wrap and design jobs from first inquiry to a confirmed order. Production continues on the linked order.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {access.canManage && (
            <Button variant="outline" onClick={() => setConfigOpen(true)}><Settings2 className="h-4 w-4" /> Stage settings</Button>
          )}
          <Button variant="outline" size="icon" aria-label="Refresh" onClick={() => void load()} disabled={refreshing}>
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </Button>
          {canEdit && <Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> New opportunity</Button>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-xs text-muted-foreground">
        <span>Dates:</span>
        <SelectField aria-label="Date filter field" className="h-8 w-auto" value={dateField} onChange={(event) => setDateField(event.target.value as DateField)}>
          {DATE_FIELDS.map((field) => <option key={field.key} value={field.key}>{field.label}</option>)}
        </SelectField>
        <Input aria-label="From date" type="date" className="h-8 w-[150px]" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
        <span>to</span>
        <Input aria-label="To date" type="date" className="h-8 w-[150px]" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        <SelectField aria-label="Reporting period" className="h-8 w-auto" value={period} onChange={(event) => setPeriod(event.target.value as PeriodKey)}>
          <option value="month">Won/win rate: this month</option>
          <option value="quarter">Won/win rate: this quarter</option>
          <option value="year">Won/win rate: this year</option>
          <option value="all">Won/win rate: all time</option>
        </SelectField>
        {filteredByDate && <Button size="sm" variant="ghost" onClick={() => { setDateFrom(""); setDateTo(""); }}>Clear dates</Button>}
      </div>

      {transition.notice && (
        <div role="status" className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm", transition.notice.tone === "error" ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300" : "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200")}>
          <span>{transition.notice.message}</span>
          <button type="button" className="text-xs underline" onClick={transition.clearNotice}>Dismiss</button>
        </div>
      )}

      <CollectionView<OpportunityListRow>
        items={inRange}
        loading={refreshing}
        error={loadError}
        onRetry={() => void load()}
        message={message}
        storageKey="admin-pipeline"
        noun={["opportunity", "opportunities"]}
        views={["board", "list", "table", "cards", "calendar", "map"]}
        defaultView="board"
        getId={(row) => row.id}
        title={(row) => row.name}
        subtitle={(row) => [row.company || row.contact_name || "No contact", serviceLabel(row.service_category), staffName(staff, row.owner_id)].filter(Boolean).join(" · ")}
        media={() => <IconTile icon={GitBranchPlus} />}
        badge={(row) => (
          <span className="flex flex-wrap items-center gap-1">
            {row.is_rush && <Zap className="h-3.5 w-3.5 text-amber-500" aria-label="Rush" />}
            <StageBadge stage={row.stage} />
            <FollowUpBadge row={row} />
          </span>
        )}
        meta={(row) => (
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold text-foreground">{usd(row.value)}</span>
            <span>Close {fmtDate(row.expected_close_date, false)}</span>
          </span>
        )}
        searchText={(row) => [row.name, row.company, row.contact_name, row.contact_email, row.contact_phone, row.opportunity_number, staffName(staff, row.owner_id), serviceLabel(row.service_category), STAGE_META[row.stage].label].filter(Boolean).join(" ")}
        columns={columns}
        sorts={[{ id: "created", label: "Created", get: (row) => row.created_at }, { id: "stage_entered", label: "Time in stage", get: (row) => row.stage_entered_at }]}
        defaultSort={{ id: "close", dir: "asc" }}
        filters={filters}
        stats={stats}
        boards={[{
          id: "stage",
          label: "Stage",
          lanes,
          lane: (row) => row.stage,
          onMove: canEdit ? (targets, lane) => moveStage(targets, lane as PipelineStage) : undefined,
        }, {
          id: "owner",
          label: "Salesperson",
          lanes: staff.map((member) => ({ id: member.id, label: member.full_name || member.email || "Staff", droppable: canReassign })),
          lane: (row) => row.owner_id ?? "",
          onMove: canReassign ? (targets, lane) => patchRows(targets, { owner_id: lane }, "Reassigned") : undefined,
        }]}
        dates={[
          { id: "expected_close", label: "Expected close date", get: (row) => row.expected_close_date },
          { id: "requested_completion", label: "Requested completion date", get: (row) => row.requested_completion_date },
          { id: "next_action", label: "Next follow-up", get: (row) => row.next_action_due },
          { id: "created", label: "Created date", get: (row) => row.created_at },
        ]}
        map={{
          getLocation: (row) => {
            const place = places.get(row.id);
            return place && (place.address || (place.lat && place.lng)) ? place : null;
          },
          color: (row) => (row.stage === "closed_won" ? "#10b981" : row.stage === "closed_lost" ? "#64748b" : undefined),
        }}
        actions={actions}
        empty={canEdit ? "No opportunities yet. Add one from a website inquiry, an existing customer, or a new contact." : "No opportunities are assigned to you yet."}
        preview={(row) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <StageBadge stage={row.stage} />
              <span className="text-lg font-semibold">{usd(row.value)}</span>
              {isActiveStage(row.stage) && <span className="text-sm text-muted-foreground">· {row.probability}% · {usd(Math.round((row.value * row.probability) / 100))} weighted</span>}
            </div>
            <div>
              <FieldRow label="Number">{row.opportunity_number}</FieldRow>
              <FieldRow label="Service">{serviceLabel(row.service_category)}</FieldRow>
              <FieldRow label="Company">{row.company || "—"}</FieldRow>
              <FieldRow label="Contact">{row.contact_name || "—"}</FieldRow>
              <FieldRow label="Email">{row.contact_email || "—"}</FieldRow>
              <FieldRow label="Owner">{staffName(staff, row.owner_id)}</FieldRow>
              <FieldRow label="Expected close">{fmtDate(row.expected_close_date)}</FieldRow>
              <FieldRow label="Requested completion">{fmtDate(row.requested_completion_date)}{row.is_rush ? " · Rush" : ""}</FieldRow>
              <FieldRow label="Next action">{row.next_action ? `${row.next_action} (${fmtDate(row.next_action_due)})` : "—"}</FieldRow>
              <FieldRow label="Current quote">{row.current_quote ? `v${row.current_quote.version} · ${usd(row.current_quote.amount)} · ${row.current_quote.status.replace(/_/g, " ")}` : "None linked"}</FieldRow>
              {places.get(row.id)?.address && <FieldRow label="Address">{places.get(row.id)?.address}</FieldRow>}
              {row.lost_reason && <FieldRow label="Loss reason">{row.lost_reason}</FieldRow>}
              {row.hold_reason && <FieldRow label="On hold">{row.hold_reason} · follow up {fmtDate(row.hold_follow_up_date)}</FieldRow>}
            </div>
            {canEdit && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">Change stage</p>
                <div className="flex flex-wrap gap-1.5">
                  {STAGE_ORDER.map((stage) => (
                    <Button key={stage} size="sm" variant={stage === row.stage ? "default" : "outline"} disabled={stage === row.stage || transition.pendingId === row.id}
                      onClick={() => transition.request(target(row), stage)}>
                      {STAGE_META[stage].short}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        previewActions={(row) => <Button className="w-full" onClick={() => openWorkspace(row.id)}><ExternalLink className="h-4 w-4" /> Open workspace</Button>}
      />

      {transition.element}

      <OpportunityCreateDialog
        open={createOpen}
        onClose={() => { setCreateOpen(false); clearSubmissionParam(); }}
        staff={staff}
        access={access}
        initialSubmissionId={submissionId}
        onCreated={(opportunity) => {
          setCreateOpen(false);
          clearSubmissionParam();
          setMessage({ text: "Opportunity created." });
          router.push(`/admin/pipeline/${opportunity.id}`);
        }}
      />

      <StageConfigDialog
        open={configOpen}
        initial={data.stageConfig}
        onClose={() => setConfigOpen(false)}
        onSaved={() => void load()}
      />
    </div>
  );
}

/**
 * Where each opportunity is, for the map: the prospect it came from (its
 * pinned location or address), else the linked customer's saved address.
 * Fails soft: roles that can't read prospects or addresses just get fewer pins.
 */
async function loadPlaces(rows: OpportunityListRow[]): Promise<Map<string, Place>> {
  const places = new Map<string, Place>();
  try {
    const { prospects } = await adminApi<{ prospects: ProspectLink[] }>("/api/admin/prospects");
    for (const prospect of prospects) {
      if (!prospect.opportunity_id) continue;
      const address = joinAddress(prospect.address, prospect.city, prospect.state, prospect.zip) || null;
      if (address || (prospect.lat && prospect.lng)) places.set(prospect.opportunity_id, { lat: prospect.lat, lng: prospect.lng, address });
    }
  } catch {
    /* prospects are optional for the map */
  }
  const missing = rows.filter((row) => !places.has(row.id) && row.customer_user_id);
  if (missing.length) {
    try {
      const saved = await loadUserAddresses(missing.map((row) => row.customer_user_id as string));
      for (const row of missing) {
        const address = saved.get(row.customer_user_id as string);
        if (address) places.set(row.id, { address });
      }
    } catch {
      /* addresses are optional for the map */
    }
  }
  return places;
}

function FollowUpText({ row }: { row: OpportunityListRow }) {
  if (row.stage === "on_hold") {
    return <span className={cn(isOverdue(row.hold_follow_up_date) && "font-medium text-red-600 dark:text-red-300")}>{fmtDate(row.hold_follow_up_date)}</span>;
  }
  if (!isActiveStage(row.stage)) return <span className="text-muted-foreground">—</span>;
  if (!row.next_action_due) return <span className="text-amber-700 dark:text-amber-300">Not scheduled</span>;
  return <span className={cn(isOverdue(row.next_action_due) ? "font-medium text-red-600 dark:text-red-300" : "text-muted-foreground")}>{fmtDate(row.next_action_due)}</span>;
}

function FollowUpBadge({ row }: { row: OpportunityListRow }) {
  const due = row.stage === "on_hold" ? row.hold_follow_up_date : row.next_action_due;
  if (row.stage !== "on_hold" && !isActiveStage(row.stage)) return null;
  if (!due) return <Badge className="border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300"><CircleAlert className="mr-1 h-3 w-3" />No next action</Badge>;
  if (isOverdue(due)) return <Badge className="border-transparent bg-red-500/15 text-red-700 dark:text-red-300"><CircleAlert className="mr-1 h-3 w-3" />Overdue</Badge>;
  return null;
}

function StageSelect({ row, disabled, onMove }: { row: OpportunityListRow; disabled: boolean; onMove: (to: PipelineStage) => void }) {
  return (
    <SelectField
      aria-label={`Stage for ${row.name}`}
      className="h-8 w-auto min-w-[140px] text-xs"
      value={row.stage}
      disabled={disabled}
      onChange={(event) => onMove(event.target.value as PipelineStage)}
    >
      {STAGE_ORDER.map((stage) => <option key={stage} value={stage}>{STAGE_META[stage].label}</option>)}
    </SelectField>
  );
}
