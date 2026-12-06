'use client';
import Link from 'next/link';
import { useState } from 'react';
import { istDateLabel } from '@sabzi/shared/membership';
import { Badge, Button, Card, Confirm, Empty, Field, Input, PageTitle, Select, Skeleton, Table, Tabs } from '../../../components/ui';
import { rpc } from '../../../lib/supabase';
import { useData } from '../../../lib/hooks';
import { MEMBER_STATUS_LABELS, memberTone, type MemberRow, type MemberStatus } from '../../../lib/membership';

type StatusTab = 'all' | MemberStatus;
const TABS: { value: StatusTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Members' },
  { value: 'grace', label: 'In grace' },
  { value: 'trial', label: 'Trial' },
  { value: 'free', label: 'Free until' },
  { value: 'expired', label: 'Ended' },
  { value: 'never', label: 'Never joined' },
];

/** Membership (spec §9): every buyer and vendor with their membership; owner can give days or cancel. */
export default function MembersPage() {
  const [tab, setTab] = useState<StatusTab>('all');
  const [role, setRole] = useState<'' | 'buyer' | 'vendor'>('');
  const [search, setSearch] = useState('');
  const [giving, setGiving] = useState<MemberRow | null>(null);
  const [days, setDays] = useState('30');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const d = useData(
    () => rpc<MemberRow[]>('admin_members', {
      p_role: role || null, p_status: tab === 'all' ? null : tab, p_search: search.trim() || null, p_limit: 200,
    }),
    [tab, role, search],
  );

  const open = (m: MemberRow) => {
    setGiving(m);
    setDays('30');
    setNote('');
    setError(null);
  };
  const give = async () => {
    if (!giving) return;
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 366) return setError('Give 1 to 366 days.');
    if (!note.trim()) return setError('Add a note so the team knows why.');
    try {
      await rpc('admin_grant_membership', { p_user_id: giving.user_id, p_days: n, p_note: note.trim() });
      setMsg(`Gave ${n} days to ${giving.name}.`);
      setGiving(null);
      d.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <>
      <PageTitle
        title="Members"
        actions={
          <>
            <Select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
              <option value="">Buyers and vendors</option>
              <option value="buyer">Buyers</option>
              <option value="vendor">Vendors</option>
            </Select>
            <Input aria-label="Search by name" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} />
          </>
        }
      />
      {msg ? <p role="status" className="mb-md">{msg}</p> : null}
      <div className="mb-md"><Tabs value={tab} onChange={setTab} options={TABS} /></div>
      {d.loading && !d.data ? (
        <Skeleton rows={6} />
      ) : d.error ? (
        <Card><Empty title="Couldn't load members" body={d.error} /></Card>
      ) : (
        <Table
          head={['Name', 'Role', 'Membership', 'Valid until', '']}
          empty={(d.data ?? []).length === 0 ? <Empty title="Nobody here" body="Try another tab or search." /> : null}
        >
          {(d.data ?? []).map((m) => (
            <tr key={m.user_id}>
              <td className="px-[20px] py-sm">
                <Link className="text-accent" href={m.role === 'vendor' ? `/vendors/${m.user_id}` : `/buyers/${m.user_id}`}>{m.name}</Link>
              </td>
              <td className="px-[20px] py-sm capitalize">{m.role}</td>
              <td className="px-[20px] py-sm"><Badge tone={memberTone(m.status)}>{MEMBER_STATUS_LABELS[m.status]}</Badge></td>
              <td className="px-[20px] py-sm tabular-nums">{m.ends_at ? istDateLabel(m.ends_at) : '—'}</td>
              <td className="px-[20px] py-sm text-right"><Button variant="secondary" onClick={() => open(m)}>Give days</Button></td>
            </tr>
          ))}
        </Table>
      )}
      <Confirm
        open={giving != null}
        title={`Give membership days to ${giving?.name ?? ''}`}
        body="Days are added after any membership they already have. Use this for pilot vendors or cash payments."
        confirmLabel="Give"
        onCancel={() => setGiving(null)}
        onConfirm={give}
      >
        <div className="mt-md flex flex-col gap-md">
          <Field label="Days"><Input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></Field>
          <Field label="Note" error={error}><Input maxLength={200} placeholder="Pilot vendor, paid cash…" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      </Confirm>
    </>
  );
}
