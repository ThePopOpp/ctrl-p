// One-off: find Square payments that Square shows COMPLETED but Ctrl+P still
// shows as pending/unpaid (missed while the webhook was redirected).
//
// READ-ONLY. Lists payments via Square's Payments API and reads Supabase.
// Writes nothing.
//
//   node --env-file=.env.local scripts/reconcile-square-payments.mjs [--env production|sandbox|both] [--since ISO]
//
// --since defaults to the last square_payment_webhook_processed row in
// activity_logs, else the first Square payment we ever created.

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const envs = !args.env || args.env === "both" ? ["production", "sandbox"] : [args.env];

const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const API_VERSION = process.env.SQUARE_API_VERSION || "2026-01-22";
if (!SB_URL || !SB_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

async function sb(path) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  return res.json();
}

async function squarePayments(environment, since) {
  const token = process.env[`SQUARE_${environment.toUpperCase()}_ACCESS_TOKEN`];
  if (!token) return { skipped: `SQUARE_${environment.toUpperCase()}_ACCESS_TOKEN not set` };
  const base = environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
  const out = [];
  let cursor;
  do {
    const qs = new URLSearchParams({ begin_time: since, sort_order: "ASC", limit: "100" });
    if (cursor) qs.set("cursor", cursor);
    const res = await fetch(`${base}/v2/payments?${qs}`, {
      headers: { Authorization: `Bearer ${token}`, "Square-Version": API_VERSION, Accept: "application/json" },
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`Square ${environment} ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
    out.push(...(body.payments ?? []));
    cursor = body.cursor;
  } while (cursor);
  return { payments: out };
}

const lastSuccess = (await sb("activity_logs?select=created_at&action=eq.square_payment_webhook_processed&order=created_at.desc&limit=1"))[0];
const ours = await sb("payments?select=id,order_id,status,amount,provider_payment_id,created_at,billing_contact,orders(id,order_number,status,payment_status)&provider=eq.square");
const firstOurs = ours.map((p) => p.created_at).sort()[0];
const since = args.since || lastSuccess?.created_at || firstOurs || new Date(Date.now() - 90 * 864e5).toISOString();

console.log(`Last processed webhook: ${lastSuccess?.created_at ?? "none ever recorded"}`);
console.log(`Listing Square payments since ${since}. Ctrl+P has ${ours.length} Square payment row(s). DRY RUN, nothing is written.\n`);

const byKey = new Map();
for (const p of ours) {
  const sq = p.billing_contact?.square ?? {};
  for (const k of [p.provider_payment_id, sq.square_payment_id, sq.square_order_id]) if (k) byKey.set(k, p);
}

const needsFix = [];
for (const environment of envs) {
  const result = await squarePayments(environment, since);
  if (result.skipped) {
    console.log(`[${environment}] skipped: ${result.skipped}`);
    continue;
  }
  const { payments } = result;
  let matched = 0;
  let unmatched = 0;
  for (const sp of payments) {
    const p = byKey.get(sp.id) || byKey.get(sp.order_id);
    if (!p) {
      unmatched++; // e.g. Channel Cast invoices on the same Square account
      continue;
    }
    matched++;
    const ourStatus = p.status;
    const orderPay = p.orders?.payment_status ?? null;
    if (sp.status === "COMPLETED" && (ourStatus !== "paid" || (orderPay && orderPay !== "paid"))) {
      needsFix.push({
        environment,
        order: p.orders?.order_number ?? p.order_id,
        order_id: p.order_id,
        payment_row: p.id,
        square_payment_id: sp.id,
        square_order_id: sp.order_id,
        square_status: sp.status,
        amount: (sp.total_money?.amount ?? sp.amount_money?.amount ?? 0) / 100,
        paid_at: sp.updated_at,
        our_payment_status: ourStatus,
        our_order_payment_status: orderPay,
      });
    }
  }
  console.log(`[${environment}] ${payments.length} Square payment(s): ${matched} matched to Ctrl+P, ${unmatched} not ours (ignored)`);
}

console.log(`\nCOMPLETED in Square but not paid in Ctrl+P: ${needsFix.length}`);
if (needsFix.length) console.table(needsFix);

const neverPaid = ours.filter((p) => p.status !== "paid" && !needsFix.some((n) => n.payment_row === p.id));
if (neverPaid.length) {
  console.log(`\nCtrl+P Square payments still unpaid with no COMPLETED Square payment found (likely never paid):`);
  console.table(neverPaid.map((p) => ({ order: p.orders?.order_number ?? p.order_id, payment_row: p.id, status: p.status, amount: p.amount, env: p.billing_contact?.square?.environment, created: p.created_at })));
}
