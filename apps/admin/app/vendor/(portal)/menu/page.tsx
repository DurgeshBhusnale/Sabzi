'use client';
import Link from 'next/link';
import { toIstDate } from '@sabzi/shared/format';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { Notice, OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { MenuEditor } from '../../../../components/vendor/MenuEditor';
import { DealPanel } from '../../../../components/vendor/DealPanel';
import { getCategories, getLastMenu, getMenu, getStopsToday, getUsualDaily, myDealToday, publicImage, publishMenu, sendDeal, setSoldOut } from '../../../../lib/vendor/api';
import { buildMenuRows } from '../../../../lib/vendor/menu';
import { stopPhase } from '../../../../lib/vendor/today';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';
import { useState } from 'react';

export default function MenuPage() {
  const v = useVendor();
  const online = useOnline();
  const uid = v.account!.user_id;
  const today = toIstDate();
  const [notice, setNotice] = useState<string | null>(null);
  const d = useData(async () => {
    const [usual, menu, last, categories, deal, stops] = await Promise.all([getUsualDaily(), getMenu(uid, today), getLastMenu(uid, today), getCategories(), myDealToday(), getStopsToday()]);
    return { usual, menu, last, categories, deal, stops };
  }, [uid, today]);
  if (d.loading && !d.data) return <Skeleton rows={10} />;
  if (!d.data) return <Card><Empty title="Couldn't load your menu" body="Check your internet and try again." action={<Button onClick={d.reload}>Try again</Button>} /></Card>;
  const { usual, menu, last, categories, deal, stops } = d.data;
  const published = !!menu?.published_at;
  const ahead = stops.filter((s) => ['upcoming', 'at_gate', 'leaving_soon'].includes(stopPhase(s)));
  const photo = publicImage('stock-photos', menu?.stock_photo_path);
  return (
    <div className="flex flex-col gap-lg">
      <PageHead title="Today's menu" sub={published ? `Published · buyers see these prices today` : 'Not published yet today. Buyers see your last menu until you publish.'} />
      <OfflineNotice online={online} />
      {notice ? <Notice tone="green">{notice}</Notice> : null}
      {usual.length === 0 ? (
        <Card><Empty title="No daily items yet" body="Pick the vegetables and fruits you usually sell." action={<Link className="font-semibold text-accent" href="/vendor/items">Go to My items</Link>} /></Card>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-lg">
          <MenuEditor key={menu?.updated_at ?? 'new'} rows={buildMenuRows(usual, published ? menu!.lines : null, last?.lines ?? null)} lastMenu={last?.lines ?? null} categories={categories} published={published}
            onPublish={async (items) => {
              const r = await publishMenu(today, items);
              setNotice(`Menu published with ${r.items} items. ${r.followers} followers can see it.`);
              d.reload();
            }}
            onSoldOut={async (itemId, so) => { await setSoldOut(itemId, so); }} />
          <div className="flex flex-col gap-md">
            <Card className="flex flex-col gap-xs">
              <h2 className="font-heading text-xl italic">Stock photo</h2>
              {photo ? <img src={photo} alt="Today's stock" className="rounded-photo" /> : null}
              <p className="text-sm text-text-secondary">{photo ? 'Taken today with the phone app.' : 'Take today’s stock photo with the phone app at your tempo or thela. Buyers trust real photos.'}</p>
            </Card>
            {published ? (
              <DealPanel lines={menu!.lines} alreadySentAt={deal?.sent_at ?? null} remainingFollowers={ahead.reduce((n, s) => n + s.followers, 0)} hasRemainingStops={ahead.length > 0}
                onSend={async (items) => { const r = await sendDeal(items); setNotice(`Deal sent to ${r.followers} followers.`); d.reload(); }} />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
