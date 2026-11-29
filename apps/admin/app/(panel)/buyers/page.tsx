'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { AdminBuyerRow } from '@sabzi/shared/catalogue';
import { formatIstRelative } from '@sabzi/shared/format';
import { Badge, Card, Empty, Field, Input, PageTitle, Skeleton, Table, Tabs } from '../../../components/ui';
import { rpc } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { BUYER_FILTERS, countBuyers, filterBuyers, type BuyerFilter } from '../../../lib/people';

/** Buyers (vendor catalogue, 2026-11-29): everyone who shops on Pheri. Phones are masked. */
export default function Buyers() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [society, setSociety] = useState('');
  const [tab, setTab] = useState<BuyerFilter>('all');
  const d = useData(() => rpc<AdminBuyerRow[]>('admin_buyers', { p_q: search || null }), [search]);
  const all = d.data ?? [];
  const rows = filterBuyers(all, tab, society);
  const counts = countBuyers(all);
  return (
    <>
      <PageTitle title="Buyers" />
      <Card className="mb-md grid grid-cols-[1fr_1fr] items-end gap-sm">
        <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
          <Field label="Search by name (press Enter)"><Input aria-label="Search by name" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setSearch(q.trim())} /></Field>
        </form>
        <Field label="Society"><Input aria-label="Society" value={society} onChange={(e) => setSociety(e.target.value)} placeholder="e.g. Green Park" /></Field>
      </Card>
      <div className="mb-md">
        <Tabs value={tab} onChange={setTab} options={BUYER_FILTERS.map((f) => ({ value: f.value, label: f.label, count: counts[f.value] }))} />
      </div>
      {d.loading && !d.data ? (
        <Skeleton rows={8} />
      ) : d.error ? (
        <Card><Empty title="Couldn't load buyers" body={d.error} /></Card>
      ) : (
        <>
          {all.length >= 500 ? <p className="mb-sm text-sm text-text-secondary">Showing the newest 500 buyers. Search by name to find others.</p> : null}
          <Table head={['Name', 'Phone', 'Societies', 'Orders', 'Last order', 'Reports filed', 'Reviews', 'Joined']} empty={rows.length === 0 ? <Empty title="No buyers match" /> : null}>
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-surface-2">
                <td className="px-[20px] py-sm">
                  <Link className="font-medium text-primary" href={`/buyers/${b.id}`}>{b.name}</Link>
                  {b.deleted ? <span className="ml-xs"><Badge>Deleted</Badge></span> : null}
                </td>
                <td className="px-[20px] py-sm tabular-nums">{b.phone_masked ?? '—'}</td>
                <td className="px-[20px] py-sm">{b.societies.join(', ') || '—'}</td>
                <td className="px-[20px] py-sm tabular-nums">{b.open_orders ? `${b.orders} (${b.open_orders} open)` : b.orders}</td>
                <td className="px-[20px] py-sm">{b.last_order_at ? formatIstRelative(b.last_order_at) : '—'}</td>
                <td className="px-[20px] py-sm">{b.reports_filed ? <Badge tone="amber">{String(b.reports_filed)}</Badge> : '0'}</td>
                <td className="px-[20px] py-sm">{b.reviews}</td>
                <td className="px-[20px] py-sm">{formatIstRelative(b.created_at)}</td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </>
  );
}
