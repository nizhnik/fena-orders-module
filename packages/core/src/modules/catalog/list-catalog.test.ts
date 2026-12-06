import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../shared/config.js';
import { systemClock } from '../../shared/clock.js';
import type { Deps } from '../../shared/deps.js';
import { resetDb, startTestDb, type TestDb } from '../../../test/db.js';
import { createProduct } from '../../../test/factories.js';
import { listCatalog } from './list-catalog.js';

let t: TestDb;
let deps: Deps;

beforeAll(async () => {
  t = await startTestDb();
  deps = {
    db: t.db, clock: systemClock, logger: pino({ level: 'silent' }),
    config: loadConfig({ DATABASE_URL: t.url }),
  } as Deps;
});
afterAll(() => t.stop());
beforeEach(() => resetDb(t.db));

describe('listCatalog', () => {
  it('derives price and availability for the customer currency', async () => {
    await createProduct(t.db, { id: 'p1', price_gbp_minor: 1000, price_eur_minor: 1200, in_stock: 5 });
    await createProduct(t.db, { id: 'p2', price_gbp_minor: 500, price_eur_minor: null });
    await createProduct(t.db, { id: 'p3', in_stock: 0, allow_selling_when_out_of_stock: true });
    await createProduct(t.db, { id: 'p4', in_stock: 0 });
    const { items } = await listCatalog(deps, { orderCurrency: 'EUR' });
    expect(items.map((i) => [i.id, i.priceMinor, i.availability, i.currency])).toEqual([
      ['p1', 1200, 'in_stock', 'EUR'],
      ['p2', null, 'not_priced', 'EUR'],
      ['p3', 1200, 'backorder', 'EUR'],
      ['p4', 1200, 'out_of_stock', 'EUR'],
    ]);
    const gbp = await listCatalog(deps, { orderCurrency: 'GBP' });
    expect(gbp.items[1]).toMatchObject({ priceMinor: 500, availability: 'in_stock' });
  });
});
