'use client';
import { useState } from 'react';
import { historyLine, type AdminHistory } from '@sabzi/shared/catalogue';
import { formatIstRelative } from '@sabzi/shared/format';
import { Button, Card, Empty, Field, Skeleton } from './ui';
import { rpc } from '../lib/supabase';
import { useData } from '../lib/hooks';

/** Internal admin notes (team only) and the action history of one vendor or buyer. */
export function NotesAndHistory({ subjectId }: { subjectId: string }) {
  const h = useData(() => rpc<AdminHistory>('admin_history', { p_subject: subjectId }), [subjectId]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    if (!text.trim()) return setError('Write a note first.');
    setBusy(true);
    setError(null);
    try {
      await rpc('admin_add_note', { p_subject: subjectId, p_text: text });
      setText('');
      h.reload();
    } catch (e) {
      setError((e as Error).message === 'note_too_long' ? 'Keep it under 1,000 characters.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (h.loading && !h.data) return <Skeleton rows={4} />;
  if (!h.data) return <Card><Empty title="Couldn't load notes" body={h.error ?? undefined} /></Card>;
  return (
    <div className="grid grid-cols-2 gap-lg">
      <Card className="flex flex-col gap-sm">
        <h2 className="font-heading text-xl italic">Internal notes</h2>
        <p className="text-sm text-text-secondary">Only the Pheri team sees these.</p>
        <Field label={`New note (${text.trim().length}/1000)`} error={error}>
          <textarea aria-label="New note" maxLength={1000} rows={3} value={text} onChange={(e) => setText(e.target.value)}
            className="rounded-input border border-border bg-surface px-[14px] py-xs text-[15px] font-normal focus:border-accent focus:outline-none" />
        </Field>
        <div><Button onClick={add} loading={busy}>Add note</Button></div>
        {h.data.notes.length === 0 ? <p className="text-text-secondary">No notes yet.</p> : null}
        {h.data.notes.map((n) => (
          <div key={n.id} className="border-t border-border pt-xs" data-testid="note">
            <p className="whitespace-pre-wrap">{n.text}</p>
            <p className="text-xs text-text-muted">{`${n.author_name} · ${formatIstRelative(n.created_at)}`}</p>
          </div>
        ))}
      </Card>
      <Card className="flex flex-col gap-xs">
        <h2 className="font-heading text-xl italic">History</h2>
        {h.data.actions.length === 0 ? <p className="text-text-secondary">Nothing yet.</p> : null}
        {h.data.actions.map((a) => (
          <div key={a.id} className="border-t border-border pt-xs" data-testid="history">
            <p>{historyLine(a)}</p>
            <p className="text-xs text-text-muted">{`${a.actor_name ? (a.actor_is_admin ? a.actor_name : `${a.actor_name} (themselves)`) : 'Pheri'} · ${formatIstRelative(a.created_at)}`}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}
