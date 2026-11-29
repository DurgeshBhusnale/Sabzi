'use client';
import { useState } from 'react';
import { formatIstTime, formatPrice } from '@sabzi/shared/format';
import type { PriceUnit } from '@sabzi/shared/constants';
import { Button, Card, Input } from '../ui';
import { Notice } from './ui';
import { pctOff } from '../../lib/vendor/menu';
import { friendly } from '../../lib/vendor/strings';

type Line = { itemId: string; name: string; price: number; unit: PriceUnit; soldOut: boolean };
const istHour = (d: Date) => (d.getUTCHours() + 5.5) % 24;

/** V-11 evening deal: unsold items, a lower price (−10 % / −20 % or typed), preview, once a day, to followers at stops still ahead. */
export function DealPanel({ lines, alreadySentAt, remainingFollowers, hasRemainingStops, now = new Date(), onSend }: {
  lines: Line[]; alreadySentAt: string | null; remainingFollowers: number; hasRemainingStops: boolean; now?: Date; onSend: (items: { item_id: string; deal_price: number }[]) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unsold = lines.filter((l) => !l.soldOut);
  const chosen = unsold.filter((l) => picked[l.itemId] != null);
  const send = async () => {
    if (chosen.some((l) => !(picked[l.itemId]! >= 1 && picked[l.itemId]! < l.price))) return setError('The deal price must be lower than today’s price.');
    setBusy(true);
    setError(null);
    try {
      await onSend(chosen.map((l) => ({ item_id: l.itemId, deal_price: picked[l.itemId]! })));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="flex flex-col gap-sm">
      <div><h2 className="font-heading text-xl italic">Evening deal</h2><p className="text-sm text-text-secondary">Drop prices on what is left. Followers at your remaining stops get one alert. One deal a day.</p></div>
      {alreadySentAt ? <Notice tone="green">{`Today’s deal went out at ${formatIstTime(alreadySentAt)}. Next one tomorrow.`}</Notice>
        : !hasRemainingStops ? <p className="text-sm text-text-secondary">No stops left today, so there is no one to send a deal to.</p>
        : unsold.length === 0 ? <p className="text-sm text-text-secondary">Everything is sold out today.</p>
        : (
          <>
            {istHour(now) < 16 ? <p className="text-xs text-text-muted">Deals work best after 4 PM, when buyers plan dinner.</p> : null}
            <div className="divide-y divide-divider">
              {unsold.map((l) => (
                <div key={l.itemId} className="flex flex-wrap items-center gap-sm py-xs text-sm">
                  <input type="checkbox" className="h-4 w-4" aria-label={`Add ${l.name} to the deal`} checked={picked[l.itemId] != null}
                    onChange={(e) => setPicked((p) => { const n = { ...p }; if (e.target.checked) n[l.itemId] = pctOff(l.price, 10); else delete n[l.itemId]; return n; })} />
                  <span className="min-w-[8rem] flex-1">{`${l.name} · ${formatPrice(l.price, l.unit)}`}</span>
                  {picked[l.itemId] != null ? (
                    <>
                      <Button variant="secondary" aria-label={`−10% on ${l.name}`} onClick={() => setPicked({ ...picked, [l.itemId]: pctOff(l.price, 10) })}>−10%</Button>
                      <Button variant="secondary" aria-label={`−20% on ${l.name}`} onClick={() => setPicked({ ...picked, [l.itemId]: pctOff(l.price, 20) })}>−20%</Button>
                      <Input aria-label={`Deal price for ${l.name}`} inputMode="numeric" className="min-h-10 w-[72px]" value={picked[l.itemId]} onChange={(e) => setPicked({ ...picked, [l.itemId]: Number(e.target.value.replace(/\D/g, '').slice(0, 3)) || 0 })} />
                    </>
                  ) : null}
                </div>
              ))}
            </div>
            {chosen.length ? <div className="rounded-input bg-deal-amber-tint p-sm text-sm text-deal-amber-text"><b>Preview: </b>{chosen.map((l) => <span key={l.itemId} className="mr-sm">{`${l.name} ₹${l.price} → ₹${picked[l.itemId]}`}</span>)}</div> : null}
            {error ? <p className="text-sm text-error">{error}</p> : null}
            <div><Button disabled={!chosen.length} loading={busy} onClick={send}>{`Send to ${remainingFollowers} followers`}</Button></div>
          </>
        )}
    </Card>
  );
}
