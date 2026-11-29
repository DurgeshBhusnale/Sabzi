import { router } from 'expo-router';
import { Screen, TopAppBar } from '../../src/ui';
import { EditAccountView } from '../../src/features/account/EditAccountView';
import { VendorBadge } from '../../src/features/account/ProfileScreen';
import { useSession } from '../../src/features/auth/session';
import { en } from '../../src/i18n/en';

/** Edit account (ref 09): buyers reach it from Profile, vendors from Me → Profile. */
export default function EditAccount() {
  const { account } = useSession();
  if (!account) return null;
  return (
    <Screen header={<TopAppBar title={en.account.editAccount.title} onBack={() => router.back()} />}>
      <EditAccountView
        account={account}
        badge={account.role === 'vendor' ? <VendorBadge /> : undefined}
        onEmail={() => router.push('/account/email')}
        onPhone={() => router.push('/account/phone')}
      />
    </Screen>
  );
}
