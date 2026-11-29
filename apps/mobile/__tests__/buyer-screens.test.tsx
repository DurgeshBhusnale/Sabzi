import { fireEvent, screen } from '@testing-library/react-native';
import { renderUi } from '../src/test/render';
import { FollowSheet } from '../src/features/buyer/FollowSheet';
import { SocietySwitcher } from '../src/features/buyer/SocietySwitcher';
import { SocietyPicker } from '../src/features/buyer/SocietyPicker';
import type { SavedSociety } from '../src/features/buyer/types';

const saved = (name: string, primary = false): SavedSociety => ({ id: name, name, area: 'karve_nagar', address: '', lat: 18.49, lng: 73.82, flats_count: 100, is_primary: primary });

describe('B-07 follow sheet', () => {
  it('pre-selects current society and follows with prefs', async () => {
    const onFollow = jest.fn(async () => undefined);
    await renderUi(<FollowSheet visible vendorName="Ramesh Sabzi" societies={[saved('gp', true), saved('sh')]} servedSocietyIds={['gp', 'sh']} defaultSociety="gp" notificationsBlocked={false} onTurnOn={jest.fn()} onFollow={onFollow} following={false} onClose={jest.fn()} />);
    expect(screen.getByText('Follow Ramesh at which society?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('switch', { name: 'Evening deals' }));
    await fireEvent.press(screen.getByTestId('confirm-follow'));
    expect(onFollow).toHaveBeenCalledWith('gp', { notify_arrival: true, notify_deals: false, notify_requests: true });
  });
  it('warns when notifications are blocked', async () => {
    await renderUi(<FollowSheet visible vendorName="Ramesh" societies={[saved('gp')]} servedSocietyIds={['gp']} defaultSociety="gp" notificationsBlocked onTurnOn={jest.fn()} onFollow={jest.fn()} following={false} onClose={jest.fn()} />);
    expect(screen.getByTestId('follow-notif-blocked')).toBeTruthy();
  });
});

describe('B-04 society switcher', () => {
  it('1 saved', async () => {
    await renderUi(<SocietySwitcher visible onClose={jest.fn()} societies={[saved('Green Park', true)]} current="Green Park" onPick={jest.fn()} onMakePrimary={jest.fn()} onRemove={jest.fn()} onAdd={jest.fn()} />);
    expect(screen.getByTestId('add-society').props.accessibilityState.disabled).toBe(false);
  });
  it('3 saved disables add with a hint', async () => {
    await renderUi(<SocietySwitcher visible onClose={jest.fn()} societies={[saved('A', true), saved('B'), saved('C')]} current="A" onPick={jest.fn()} onMakePrimary={jest.fn()} onRemove={jest.fn()} onAdd={jest.fn()} />);
    expect(screen.getByTestId('add-society').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByText('You can save up to 3. Remove one to add another.')).toBeTruthy();
  });
});

describe('B-01 society picker', () => {
  const socs = [
    { id: 'gp', name: 'Green Park Residency', area: 'karve_nagar' as const, address: '', lat: 18.4895, lng: 73.8215, flats_count: 420 },
    { id: 'tv', name: 'Tulsi Vihar', area: 'sus_pashan' as const, address: '', lat: 18.5372, lng: 73.7905, flats_count: 310 },
  ];
  it('results sorted by distance near you', async () => {
    await renderUi(<SocietyPicker societies={socs} loading={false} position={{ lat: 18.537, lng: 73.79 }} locating={false} locationOff={false} onPick={jest.fn()} onNotListed={jest.fn()} />);
    expect(screen.getByText('Near you')).toBeTruthy();
    expect(screen.getAllByText(/away/)[0]!.props.children).toMatch(/Sus–Pashan/);
  });
  it('location off (search only) and no search results', async () => {
    const onNotListed = jest.fn();
    await renderUi(<SocietyPicker societies={socs} loading={false} position={null} locating={false} locationOff onPick={jest.fn()} onNotListed={onNotListed} />);
    expect(screen.getByTestId('loc-off')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('society-search'), 'Rohan');
    expect(screen.getByText("No society called 'Rohan'")).toBeTruthy();
  });
  it('loading nearby', async () => {
    await renderUi(<SocietyPicker societies={[]} loading position={null} locating locationOff={false} onPick={jest.fn()} onNotListed={jest.fn()} />);
    expect(screen.getByText('Finding societies near you…')).toBeTruthy();
  });
});

