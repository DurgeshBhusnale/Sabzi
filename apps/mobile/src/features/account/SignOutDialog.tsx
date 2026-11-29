import { router } from 'expo-router';
import { Dialog } from '../../ui';
import { signOut } from '../auth/api';
import { useSession } from '../auth/session';
import { en } from '../../i18n/en';

/** S-15 log-out confirm, shared by Settings and the buyer Profile. */
export function SignOutDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { refresh } = useSession();
  return (
    <Dialog
      visible={visible}
      kind="destructive"
      title={en.settings.logoutTitle}
      body={en.settings.logoutBody}
      confirmLabel={en.settings.logOut}
      cancelLabel={en.common.cancel}
      onCancel={onClose}
      onConfirm={async () => {
        onClose();
        await signOut();
        await refresh();
        // TECH-13: drop the signed-in screens underneath, then let index route (sign-in).
        if (router.canDismiss()) router.dismissAll();
        router.replace('/');
      }}
    />
  );
}
