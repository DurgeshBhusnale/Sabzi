'use client';
import { useRouter } from 'next/navigation';
import { Skeleton } from '../../../../components/ui';
import { OfflineNotice, PageHead, useOnline } from '../../../../components/vendor/ui';
import { ProfileView } from '../../../../components/vendor/ProfileView';
import { deleteMyAccount, getNotifyPrefs, requestEmailChange, saveName, saveVendorProfile, setMyPhone, setNotifyPref, uploadFile, verifyEmailChange } from '../../../../lib/vendor/api';
import { useData } from '../../../../lib/hooks';
import { useVendor } from '../../../../lib/vendor/session';

export default function ProfilePage() {
  const v = useVendor();
  const router = useRouter();
  const online = useOnline();
  const uid = v.account!.user_id;
  const prefs = useData(() => getNotifyPrefs(uid), [uid]);
  if (prefs.loading && !prefs.data) return <Skeleton rows={8} />;
  return (
    <div className="flex flex-col gap-md">
      <PageHead title="Profile" />
      <OfflineNotice online={online} />
      <ProfileView vendor={v.vendor!} account={v.account!} prefs={prefs.data}
        deps={{
          saveDetails: async (d) => {
            const pmc_doc_path = d.pmcFile ? await uploadFile('pmc-docs', uid, 'pmc', d.pmcFile) : undefined;
            const photo_path = d.photoFile ? await uploadFile('vendor-photos', uid, 'photo', d.photoFile) : undefined;
            await saveVendorProfile(uid, { ...d, pmc_doc_path, photo_path }, true);
            await v.reload();
          },
          saveName: async (n) => { await saveName(uid, n); await v.reload(); },
          savePhone: async (p) => { await setMyPhone(p); await v.reload(); },
          sendEmailCode: requestEmailChange,
          verifyEmail: async (e, c) => { await verifyEmailChange(e, c); await v.reload(); },
          setPref: setNotifyPref,
          deleteAccount: async () => { await deleteMyAccount(uid); router.replace('/vendor/login'); },
        }} />
    </div>
  );
}
