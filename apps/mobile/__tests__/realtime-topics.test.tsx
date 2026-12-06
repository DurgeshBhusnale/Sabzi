import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLiveStopEvents } from '../src/features/buyer/hooks';
import { useShopLiveRefresh } from '../src/features/shop/hooks';

// Mimics supabase-js: channel() returns the existing channel for a repeated topic, and on() after subscribe() throws.
const mockTopics: string[] = [];
jest.mock('../src/lib/supabase', () => {
  const channels = new Map<string, { joined: boolean; on: () => unknown; subscribe: () => unknown }>();
  return {
    getSupabase: () => ({
      channel: (topic: string) => {
        mockTopics.push(topic);
        const found = channels.get(topic);
        if (found) return found;
        const ch = {
          joined: false,
          on() {
            if (ch.joined) throw new Error(`cannot add \`postgres_changes\` callbacks for realtime:${topic} after \`subscribe()\`.`);
            return ch;
          },
          subscribe() {
            ch.joined = true;
            return ch;
          },
        };
        channels.set(topic, ch);
        return ch;
      },
      removeChannel: jest.fn(),
    }),
  };
});

function Live() {
  useLiveStopEvents(true);
  useShopLiveRefresh(true);
  return null;
}

it('two buyer screens mounted at once each get their own Realtime topic (no crash on Back to home)', async () => {
  const qc = new QueryClient();
  await render(
    <QueryClientProvider client={qc}>
      <Live />
      <Live />
    </QueryClientProvider>,
  );
  expect(new Set(mockTopics).size).toBe(4);
});
