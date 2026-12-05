import { useLocalSearchParams } from 'expo-router';
import { ReceiptView } from '../../src/features/membership/MembershipView';

export default function Receipt() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <ReceiptView id={typeof id === 'string' ? id : ''} />;
}
