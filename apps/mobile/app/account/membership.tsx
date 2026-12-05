import { MembershipView } from '../../src/features/membership/MembershipView';
import { useSession } from '../../src/features/auth/session';

export default function Membership() {
  const { account } = useSession();
  return <MembershipView role={account?.role === 'vendor' ? 'vendor' : 'buyer'} />;
}
