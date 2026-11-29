'use client';
import { useState } from 'react';
import { formatIstRelative } from '@sabzi/shared/format';
import { REVIEW_TAG_LABELS, type ReviewTag } from '@sabzi/shared/constants';
import { Button, Confirm, Empty, Field, Input } from '../ui';
import { Notice } from './ui';
import { friendly } from '../../lib/vendor/strings';

export type MyReview = { id: string; reviewer_name: string; society_name: string | null; stars: number; tags: string[]; text: string | null; vendor_reply: string | null; created_at: string };

/** V-15 on the web: ratings summary, reply (≤ 300) and report a review to the team. */
export function ReviewsView({ reviews, deps }: { reviews: MyReview[]; deps: { reply: (id: string, text: string) => Promise<void>; flag: (id: string, reason: string) => Promise<void> } }) {
  const [replying, setReplying] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [flagging, setFlagging] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ t: string; tone: 'green' | 'red' } | null>(null);
  if (!reviews.length) return <Empty title="No ratings yet" body="Buyers can rate you after following you for 3 days. Share your QR code to get more followers." />;
  const avg = reviews.reduce((n, r) => n + r.stars, 0) / reviews.length;
  const run = async (fn: () => Promise<void>, ok: string) => { try { await fn(); setMsg({ t: ok, tone: 'green' }); } catch (e) { setMsg({ t: friendly(e), tone: 'red' }); } };
  return (
    <div className="flex flex-col gap-md">
      <p className="text-text-secondary">{`${avg.toFixed(1)}★ from ${reviews.length} ${reviews.length === 1 ? 'rating' : 'ratings'}`}</p>
      {msg ? <Notice tone={msg.tone}>{msg.t}</Notice> : null}
      {reviews.map((r) => (
        <article key={r.id} className="flex flex-col gap-xs rounded-[14px] border border-border bg-surface p-md">
          <div className="flex justify-between gap-sm"><b>{`${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)} · ${r.reviewer_name}${r.society_name ? `, ${r.society_name}` : ''}`}</b><span className="text-xs text-text-muted">{formatIstRelative(r.created_at)}</span></div>
          {r.tags.length ? <p className="text-xs text-text-secondary">{r.tags.map((t) => REVIEW_TAG_LABELS[t as ReviewTag] ?? t).join(' · ')}</p> : null}
          {r.text ? <p>{r.text}</p> : null}
          {r.vendor_reply ? <p className="rounded-input bg-surface-2 p-sm text-sm"><b>Your reply: </b>{r.vendor_reply}</p> : null}
          {replying === r.id ? (
            <div className="flex flex-col gap-xs">
              <Field label="Your reply"><Input maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              <div className="flex gap-xs"><Button disabled={!text.trim()} onClick={async () => { await run(() => deps.reply(r.id, text.trim()), 'Reply posted'); setReplying(null); setText(''); }}>Post reply</Button><Button variant="tertiary" onClick={() => setReplying(null)}>Cancel</Button></div>
            </div>
          ) : (
            <div className="flex gap-xs">
              <Button variant="secondary" onClick={() => { setReplying(r.id); setText(r.vendor_reply ?? ''); }}>{r.vendor_reply ? 'Edit reply' : 'Reply'}</Button>
              <Button variant="tertiary" onClick={() => setFlagging(r.id)}>Report this review</Button>
            </div>
          )}
        </article>
      ))}
      <Confirm open={!!flagging} title="Report this review to our team?" body="We check it and hide it if it breaks the rules. The rating stays until then." confirmLabel="Send to team"
        onCancel={() => setFlagging(null)} onConfirm={async () => { const id = flagging!; if (!reason.trim()) return; setFlagging(null); await run(() => deps.flag(id, reason.trim()), 'Sent to our team'); setReason(''); }}>
        <div className="mt-md"><Field label="Why should our team look at it?"><Input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
      </Confirm>
    </div>
  );
}
