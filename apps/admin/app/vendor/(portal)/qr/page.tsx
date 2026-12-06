'use client';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { PUBLIC_BASE_URL } from '@sabzi/shared/constants';
import { qrColors } from '@sabzi/shared/tokens';
import { PageHead } from '../../../../components/vendor/ui';
import { QrView } from '../../../../components/vendor/QrView';
import { buildStickerPdf, downloadPdf } from '../../../../lib/pdf';
import { publicImage } from '../../../../lib/vendor/api';
import { useVendor } from '../../../../lib/vendor/session';
import { track } from '../../../../lib/analytics';

export default function QrPage() {
  const v = useVendor();
  const vendor = v.vendor!;
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(`${PUBLIC_BASE_URL}/v/${vendor.code}`, { errorCorrectionLevel: 'H', margin: 2, width: 440, color: { dark: qrColors.fg, light: qrColors.bg } }).then(setQr).catch(() => setQr(null));
  }, [vendor.code]);
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="QR code" />
      <QrView code={vendor.code} qrDataUrl={qr} baseUrl={PUBLIC_BASE_URL}
        onSticker={async () => {
          let photo: Uint8Array | null = null;
          const url = publicImage('vendor-photos', vendor.photo_path);
          if (url) {
            const res = await fetch(url).catch(() => null);
            if (res?.ok) photo = new Uint8Array(await res.arrayBuffer());
          }
          const { pdf } = await buildStickerPdf({ name: vendor.display_name, code: vendor.code, verified: vendor.status === 'verified', photoJpg: photo });
          downloadPdf(pdf, `sticker-${vendor.code}.pdf`);
          track('sticker_pdf_downloaded', { has_photo: !!photo, verified: vendor.status === 'verified' });
        }} />
    </div>
  );
}
