'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { formatIstRelative, formatPrice, formatTimeWindow } from '@sabzi/shared/format';
import { DAY_SHORT } from '@sabzi/shared/stops';
import { REPORT_REASON_LABELS, type PriceUnit, type ReportReason } from '@sabzi/shared/constants';
import type { AdminOrder } from '@sabzi/shared/orders';
import { Badge, Button, Card, Confirm, Empty, Field, Input, PageTitle, Skeleton, Table, Tabs } from '../../../../components/ui';
import { MembershipCard } from '../../../../components/membership';
import { OrdersPanel } from '../../../../components/orders';
import { NotesAndHistory } from '../../../../components/notes';
import { VendorItemsPanel } from '../../../../components/vendorItems';
import { rpc, sb } from '../../../../lib/supabase';
import { useData } from '../../../../lib/hooks';
import { STATUS_LABEL, STATUS_TONE } from '../../../../lib/vendorStatus';
import { buildStickerPdf, downloadPdf } from '../../../../lib/pdf';
import { VENDOR_TABS, type VendorTab } from '../../../../lib/people';

type Review = { id: string; stars: number; tags: string[]; text: string | null; vendor_reply: string | null; status: 'visible' | 'hidden'; hidden_reason: string | null; created_at: string; buyer_id: string; reviewer_name: string; open_flags: number };
type Report = { id: string; reason: ReportReason; text: string | null; status: string; resolution_note: string | null; created_at: string; reporter_id: string; reporter_name: string };

type VendorDetail = {
  vendor: { user_id: string; display_name: string; vehicle: string; vehicle_no: string | null; pmc_vendor_id: string | null; pmc_doc_path: string | null; photo_path?: string | null; delivery_available: boolean; allow_calls: boolean; status: keyof typeof STATUS_LABEL; status_reason: string | null; code: string; verified_at: string | null; created_at?: string };
  owner_name: string | null;
  phone: string | null;
  orders_paused: boolean;
  stops: { id: string; gate_name: string; society_name: string; days_of_week: number[]; window_start: string; window_end: string; active: boolean }[];
  menu: { items: { item_id: string; name: string; price: number; unit: PriceUnit; sold_out: boolean }[] } | null;
  reviews: Review[];
  reports: Report[];
};

type Action = 'verify' | 'needs_info' | 'rejected' | 'suspended';
const ACTION_COPY: Record<Action, { title: string; body: string; label: string; destructive?: boolean; reason?: boolean }> = {
  verify: { title: 'Verify this vendor?', body: 'Buyers will see him on their home screen and can follow him.', label: 'Verify' },
  needs_info: { title: 'Ask for more information', body: 'The vendor sees this reason and can upload a new document.', label: 'Send', reason: true },
  rejected: { title: 'Reject this vendor?', body: 'The vendor sees the reason and a number to call.', label: 'Reject', destructive: true, reason: true },
  suspended: { title: 'Suspend this vendor?', body: 'Buyers stop seeing him at once. He sees "Your account is paused".', label: 'Suspend', destructive: true, reason: true },
};

/** A-06: one vendor in one place — overview, items, orders, ratings, reports, notes and history. */
export default function VendorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const d = useData(() => rpc<VendorDetail>('admin_vendor', { p_vendor_id: id }), [id]);
  const [tab, setTab] = useState<VendorTab>('overview');
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [docUrl, setDocUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (d.loading && !d.data) return <Skeleton rows={8} />;
  if (!d.data) return <p>{d.error}</p>;
  const { vendor: v } = d.data;

  const run = async () => {
    setError(null);
    try {
      if (action === 'verify') await rpc('verify_vendor', { p_vendor_id: v.user_id });
      else await rpc('set_vendor_status', { p_vendor_id: v.user_id, p_status: action, p_reason: reason });
      setAction(null);
      setReason('');
      d.reload();
    } catch (e) {
      setError((e as Error).message === 'reason_required' ? 'Please write a reason.' : (e as Error).message);
    }
  };

  const showDoc = async () => {
    if (!v.pmc_doc_path) return;
    const { data } = await sb().storage.from('pmc-docs').createSignedUrl(v.pmc_doc_path, 300);
    setDocUrl(data?.signedUrl ?? null);
  };
  const openReports = d.data.reports.filter((r) => r.status === 'open').length;
  const counts: Partial<Record<VendorTab, number>> = { ratings: d.data.reviews.length, reports: openReports || undefined };

  return (
    <>
      <PageTitle
        title={v.display_name}
        actions={
          <>
            {v.status !== 'verified' ? <Button onClick={() => setAction('verify')}>Verify</Button> : null}
            {v.status === 'pending' ? <Button variant="secondary" onClick={() => setAction('needs_info')}>Ask for info</Button> : null}
            {v.status === 'pending' || v.status === 'needs_info' ? <Button variant="secondary" onClick={() => setAction('rejected')}>Reject</Button> : null}
            {v.status === 'verified' ? <Button variant="destructive" onClick={() => setAction('suspended')}>Suspend</Button> : null}
            <Button
              variant="secondary"
              onClick={async () => {
                let photo: Uint8Array | null = null;
                if (v.photo_path) {
                  const res = await fetch(sb().storage.from('vendor-photos').getPublicUrl(v.photo_path).data.publicUrl).catch(() => null);
                  if (res?.ok) photo = new Uint8Array(await res.arrayBuffer());
                }
                const { pdf } = await buildStickerPdf({ name: v.display_name, code: v.code, verified: v.status === 'verified', photoJpg: photo });
                downloadPdf(pdf, `sticker-${v.code}.pdf`);
              }}
            >
              QR sticker (PDF)
            </Button>
          </>
        }
      />
      <div className="mb-md flex flex-wrap items-center gap-xs">
        <Badge tone={STATUS_TONE[v.status]}>{STATUS_LABEL[v.status]}</Badge>
        {d.data.orders_paused ? <Badge tone="amber">Not taking orders today</Badge> : null}
        {openReports ? <Badge tone="red">{`${openReports} open ${openReports === 1 ? 'report' : 'reports'}`}</Badge> : null}
      </div>
      <div className="mb-lg"><MembershipCard userId={id} /></div>
      <div className="mb-lg">
        <Tabs value={tab} onChange={setTab} options={VENDOR_TABS.map((t) => ({ value: t.value, label: t.label, count: counts[t.value] }))} />
      </div>

      {tab === 'overview' ? (
        <div className="grid grid-cols-3 gap-lg">
          <Card className="flex flex-col gap-xs">
            {v.status_reason ? <p className="text-sm text-text-secondary">{`Reason: ${v.status_reason}`}</p> : null}
            <p><span className="text-text-secondary">Owner: </span>{d.data.owner_name}</p>
            <p><span className="text-text-secondary">Phone: </span><a className="text-primary" href={`tel:${d.data.phone}`}>{d.data.phone}</a></p>
            <p><span className="text-text-secondary">Vehicle: </span>{`${v.vehicle === 'tempo' ? 'Tempo' : 'Thela'} ${v.vehicle_no ?? ''}`}</p>
            <p><span className="text-text-secondary">PMC ID: </span>{v.pmc_vendor_id ?? '—'}</p>
            <p><span className="text-text-secondary">Home delivery: </span>{v.delivery_available ? 'Yes' : 'No'} · <span className="text-text-secondary">Calls: </span>{v.allow_calls ? 'Allowed' : 'Off'}</p>
            <p><span className="text-text-secondary">QR code: </span><code>{v.code}</code></p>
            {v.pmc_doc_path ? (
              <>
                <Button variant="tertiary" onClick={showDoc}>Show PMC ID photo</Button>
                {docUrl ? <img src={docUrl} alt="PMC ID document" className="rounded-photo" /> : null}
              </>
            ) : <p className="text-sm text-text-muted">No document uploaded</p>}
          </Card>
          <Card className="flex flex-col gap-xs">
            <h2 className="font-heading text-xl italic">Stops</h2>
            {d.data.stops.length === 0 ? <p className="text-text-secondary">No stops yet. Add them in the stops planner.</p> : null}
            {d.data.stops.map((s) => (
              <p key={s.id} className={s.active ? '' : 'text-text-muted line-through'}>{`${s.society_name} · ${s.gate_name} — ${s.days_of_week.map((x) => DAY_SHORT[x - 1]).join(' ')} ${formatTimeWindow(s.window_start, s.window_end)}`}</p>
            ))}
          </Card>
          <Card className="flex flex-col gap-xs">
            <h2 className="font-heading text-xl italic">Today’s menu</h2>
            {d.data.menu?.items.length ? d.data.menu.items.map((i) => <p key={i.item_id} className={i.sold_out ? 'text-text-muted line-through' : ''}>{`${i.name} — ${formatPrice(Number(i.price), i.unit)}`}</p>) : <p className="text-text-secondary">Not posted today</p>}
            <Button variant="tertiary" onClick={() => setTab('items')}>All items and prices</Button>
          </Card>
        </div>
      ) : tab === 'items' ? (
        <VendorItemsPanel vendorId={v.user_id} />
      ) : tab === 'orders' ? (
        <VendorOrders vendorId={v.user_id} />
      ) : tab === 'ratings' ? (
        <Ratings reviews={d.data.reviews} onChanged={d.reload} />
      ) : tab === 'reports' ? (
        <Reports reports={d.data.reports} />
      ) : (
        <NotesAndHistory subjectId={v.user_id} />
      )}

      <Confirm open={!!action} title={action ? ACTION_COPY[action].title : ''} body={action ? ACTION_COPY[action].body : ''} confirmLabel={action ? ACTION_COPY[action].label : ''} destructive={action ? ACTION_COPY[action].destructive : false} onCancel={() => setAction(null)} onConfirm={run}>
        {action === 'verify' ? <img src="/images/illustrations/admin-verification.webp" alt="" width={160} height={160} className="mx-auto mt-md rounded-[16px]" /> : null}
        {action && ACTION_COPY[action].reason ? <div className="mt-md"><Field label="Reason (shown to the vendor)" error={error}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div> : error ? <p className="text-error">{error}</p> : null}
      </Confirm>
    </>
  );
}

/** The latest 500 orders of this vendor (past and upcoming), with accept and delivery numbers. */
function VendorOrders({ vendorId }: { vendorId: string }) {
  const o = useData(() => rpc<AdminOrder[]>('admin_orders', { p_vendor: vendorId, p_from: '2000-01-01', p_to: '2100-01-01' }), [vendorId]);
  if (o.loading && !o.data) return <Skeleton rows={6} />;
  if (!o.data) return <Card><Empty title="Couldn't load orders" body={o.error ?? undefined} /></Card>;
  return (
    <>
      {o.data.length >= 500 ? <p className="mb-sm text-sm text-text-secondary">Showing the latest 500 orders.</p> : null}
      <OrdersPanel orders={o.data} show="vendor" />
    </>
  );
}

function Ratings({ reviews, onChanged }: { reviews: Review[]; onChanged: () => void }) {
  const [hiding, setHiding] = useState<Review | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const visible = reviews.filter((r) => r.status === 'visible');
  const avg = visible.length ? (visible.reduce((n, r) => n + r.stars, 0) / visible.length).toFixed(1) : '—';
  return (
    <div className="flex flex-col gap-md">
      <p className="text-text-secondary">{`${avg}★ from ${visible.length} public ${visible.length === 1 ? 'rating' : 'ratings'}${reviews.length > visible.length ? ` · ${reviews.length - visible.length} hidden` : ''}`}</p>
      <Table head={['Stars', 'Review', 'Buyer', 'When', 'Status', '']} empty={reviews.length === 0 ? <Empty title="No ratings yet" /> : null}>
        {reviews.map((r) => (
          <tr key={r.id}>
            <td className="px-[20px] py-sm tabular-nums">{`${r.stars}★`}</td>
            <td className="px-[20px] py-sm">
              <span className="flex flex-col">
                <span>{r.text ?? <span className="text-text-muted">No text</span>}</span>
                {r.vendor_reply ? <span className="text-xs text-text-secondary">{`Reply: ${r.vendor_reply}`}</span> : null}
                {r.hidden_reason ? <span className="text-xs text-error">{`Hidden: ${r.hidden_reason}`}</span> : null}
              </span>
            </td>
            <td className="px-[20px] py-sm"><Link className="text-accent" href={`/buyers/${r.buyer_id}`}>{r.reviewer_name}</Link></td>
            <td className="px-[20px] py-sm">{formatIstRelative(r.created_at)}</td>
            <td className="px-[20px] py-sm">
              {r.status === 'hidden' ? <Badge>Hidden</Badge> : <Badge tone="green">Public</Badge>}
              {r.open_flags ? <span className="ml-xs"><Badge tone="amber">Flagged by vendor</Badge></span> : null}
            </td>
            <td className="px-[20px] py-sm">
              {r.status === 'hidden' ? (
                <Button variant="tertiary" onClick={async () => { await rpc('show_review', { p_review_id: r.id }); onChanged(); }}>Show again</Button>
              ) : (
                <Button variant="tertiary" onClick={() => setHiding(r)}>Hide</Button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Confirm
        open={!!hiding}
        title="Hide this review?"
        body="It stops counting in his rating. The reviewer is told why."
        confirmLabel="Hide"
        destructive
        onCancel={() => setHiding(null)}
        onConfirm={async () => {
          try {
            await rpc('hide_review', { p_review_id: hiding!.id, p_reason: reason });
            setHiding(null);
            setReason('');
            onChanged();
          } catch (e) {
            setError((e as Error).message === 'reason_required' ? 'Please write a reason.' : (e as Error).message);
          }
        }}
      >
        <div className="mt-md"><Field label="Reason" error={error}><Input aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
      </Confirm>
    </div>
  );
}

function Reports({ reports }: { reports: Report[] }) {
  return (
    <div className="flex flex-col gap-md">
      <p className="text-text-secondary">
        Act on open reports in <Link className="text-accent" href="/moderation">Moderation</Link>.
      </p>
      <Table head={['Reason', 'What they said', 'Reported by', 'When', 'Status']} empty={reports.length === 0 ? <Empty title="No reports" /> : null}>
        {reports.map((r) => (
          <tr key={r.id}>
            <td className="px-[20px] py-sm">{REPORT_REASON_LABELS[r.reason]}</td>
            <td className="px-[20px] py-sm">
              <span className="flex flex-col">
                <span>{r.text ?? '—'}</span>
                {r.resolution_note ? <span className="text-xs text-text-secondary">{`Team: ${r.resolution_note}`}</span> : null}
              </span>
            </td>
            <td className="px-[20px] py-sm"><Link className="text-accent" href={`/buyers/${r.reporter_id}`}>{r.reporter_name}</Link></td>
            <td className="px-[20px] py-sm">{formatIstRelative(r.created_at)}</td>
            <td className="px-[20px] py-sm"><Badge tone={r.status === 'open' ? 'red' : 'neutral'}>{r.status === 'open' ? 'Open' : r.status === 'actioned' ? 'Actioned' : 'Kept'}</Badge></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
