import { Screen, TopAppBar } from '../../src/ui';
import { en } from '../../src/i18n/en';

/** Buyer shop revamp: Categories tab. Placeholder from the base PR; lane 1 builds the real screen. */
export default function Categories() {
  return <Screen header={<TopAppBar title={en.shop.categoriesTitle} />}>{null}</Screen>;
}
