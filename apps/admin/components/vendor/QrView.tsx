'use client';
import { Button, Card } from '../ui';

/** QR code: buyers scan it to follow the vendor; the A6 sticker PDF is the same one the team prints. */
export function QrView({ code, qrDataUrl, baseUrl, onSticker }: { code: string; qrDataUrl: string | null; baseUrl: string; onSticker: () => void }) {
  const link = `${baseUrl}/v/${code}`;
  return (
    <Card className="flex max-w-[40rem] flex-wrap items-center gap-xl">
      {qrDataUrl ? <img src={qrDataUrl} alt={`QR code for ${link}`} width={220} height={220} className="rounded-[12px] border border-border" /> : <div className="h-[220px] w-[220px] animate-pulse rounded-[12px] bg-surface-2" />}
      <div className="flex min-w-0 flex-1 flex-col gap-sm">
        <p className="text-sm text-text-secondary">Buyers scan this to follow you and see your menu. Stick it on your tempo or thela.</p>
        <p className="font-heading text-2xl tracking-wide">{code}</p>
        <p className="break-all text-sm text-accent">{link}</p>
        <div className="flex flex-wrap gap-xs"><Button onClick={onSticker}>Download sticker (PDF)</Button><Button variant="secondary" onClick={() => void navigator.clipboard?.writeText(link)}>Copy link</Button></div>
      </div>
    </Card>
  );
}
