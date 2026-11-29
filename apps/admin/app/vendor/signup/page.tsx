'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { APP_NAME } from '@sabzi/shared/constants';
import { Button, Card, Skeleton } from '../../../components/ui';
import { BusinessDetailsForm, SignupProfileForm } from '../../../components/vendor/SignupForms';
import { becomeVendor, saveVendorProfile, uploadFile } from '../../../lib/vendor/api';
import { useVendor } from '../../../lib/vendor/session';

/** Sign-up on the web, same steps as the app: account (terms, name, mobile) → business details → My items. */
export default function VendorSignup() {
  const v = useVendor();
  const router = useRouter();
  useEffect(() => {
    if (v.loading) return;
    if (v.gate === 'signed_out' || v.gate === 'buyer' || v.gate === 'admin') router.replace('/vendor/login');
    if (v.gate === 'ok') router.replace('/vendor/today');
  }, [v.loading, v.gate, router]);
  if (v.loading || (v.gate !== 'needs_signup' && v.gate !== 'needs_details')) return <div className="p-xl"><Skeleton rows={4} /></div>;
  const step = v.gate === 'needs_signup' ? 1 : 2;
  return (
    <main className="min-h-dvh bg-bg px-md py-xxl">
      <div className="mx-auto flex w-full max-w-[40rem] flex-col gap-lg">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-xs font-heading text-xl"><img src="/images/brand/app-icon.png" alt="" width={28} height={28} className="rounded-[8px]" />{`${APP_NAME} for vendors`}</span>
          <Button variant="tertiary" onClick={v.signOut}>Sign out</Button>
        </div>
        <p className="eyebrow text-text-secondary">{`Step ${step} of 2`}</p>
        <Card className="flex flex-col gap-lg">
          {step === 1 ? (
            <>
              <div><h1 className="font-heading text-[28px] leading-[32px]">Create your vendor account</h1><p className="text-sm text-text-secondary">Sell to the housing societies you visit. It takes two minutes.</p></div>
              <SignupProfileForm initialName={v.account?.name ?? ''} onSave={async (name, phone) => { await becomeVendor(name, phone); await v.reload(); }} />
            </>
          ) : (
            <>
              <div><h1 className="font-heading text-[28px] leading-[32px]">Your business</h1><p className="text-sm text-text-secondary">Our team calls you within a day to verify your shop. You can set up your items meanwhile.</p></div>
              <BusinessDetailsForm
                vendor={null}
                submitLabel="Continue"
                onSave={async (d) => {
                  const uid = v.account!.user_id;
                  const pmc_doc_path = d.pmcFile ? await uploadFile('pmc-docs', uid, 'pmc', d.pmcFile) : undefined;
                  const photo_path = d.photoFile ? await uploadFile('vendor-photos', uid, 'photo', d.photoFile) : undefined;
                  await saveVendorProfile(uid, { ...d, pmc_doc_path, photo_path }, false);
                  await v.reload();
                  router.replace('/vendor/items?welcome=1');
                }}
              />
            </>
          )}
        </Card>
      </div>
    </main>
  );
}
