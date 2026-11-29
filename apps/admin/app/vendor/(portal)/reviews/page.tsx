'use client';
import { Button, Card, Empty, Skeleton } from '../../../../components/ui';
import { OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { ReviewsView } from '../../../../components/vendor/ReviewsView';
import { flagReview, getMyReviews, replyReview } from '../../../../lib/vendor/api';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';

export default function ReviewsPage() {
  const v = useVendor();
  const online = useOnline();
  const d = useData(() => getMyReviews(v.account!.user_id));
  if (d.loading && !d.data) return <Skeleton rows={6} />;
  if (!d.data) return <Card><Empty title="Couldn't load your reviews" action={<Button onClick={d.reload}>Try again</Button>} /></Card>;
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="Reviews" />
      <OfflineNotice online={online} />
      <ReviewsView reviews={d.data} deps={{ reply: async (id, t) => { await replyReview(id, t); d.reload(); }, flag: flagReview }} />
    </div>
  );
}
