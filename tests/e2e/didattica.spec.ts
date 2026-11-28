import { test, expect } from '@playwright/test';
import { launchServer, startIcuVentilation } from './helpers';

let srv: any;
test.beforeAll(async () => { srv = await launchServer('1234'); });
test.afterAll(async () => { await srv.close(); });

// OVS 3.11: the director turns on the asynchrony teaching mode; on the learner's ventilator the asynchronous
// breaths are coloured, and with the traces frozen each coloured stretch explains itself. Off by default.
test('teaching mode: asynchronies highlighted, and explained on the frozen traces', async ({ browser }) => {
  const regia = await (await browser.newContext({ locale: 'it-IT', viewport: { width: 1440, height: 900 } })).newPage();
  const vent = await (await browser.newContext({ locale: 'it-IT', viewport: { width: 1366, height: 860 } })).newPage();
  const errors: string[] = [];
  for (const pg of [regia, vent]) pg.on('pageerror', (e) => errors.push(e.message));
  await regia.goto(srv.regiaUrl('127.0.0.1'));
  await vent.goto(`http://127.0.0.1:${srv.port}/?role=vent&pin=1234`);
  await startIcuVentilation(vent);
  await expect(regia.getByTestId('vent-list')).toContainText('ventila');

  // reverse triggering on every breath, so a coloured stretch is always on screen
  await regia.getByTestId('tab-async').click();
  await regia.getByTestId('async-reverse-trigger').click();
  await regia.getByTestId('async-apply').click();
  await expect(regia.getByTestId('async-current')).toContainText('%');

  // off by default: no badge, no zones
  await expect(vent.getByTestId('badge-didattica')).toHaveCount(0);
  await regia.getByTestId('opt-asinc-didattica').check();
  await expect(vent.getByTestId('badge-didattica')).toBeVisible();
  // the console shows the truth: a pill on the ventilator, the log line, and the box still ticked after a tab change
  await expect(regia.locator('[data-testid^="pill-teaching-"]')).toBeVisible();
  await expect(regia.getByTestId('regia-log')).toContainText('Asincronie evidenziate');
  await regia.getByTestId('tab-machine').click();
  await regia.getByTestId('tab-async').click();
  await expect(regia.getByTestId('opt-asinc-didattica')).toBeChecked();

  // after a few breaths, freeze: the coloured stretches become tappable and explain themselves
  await vent.waitForTimeout(12000);
  await vent.locator('.simvent__congela').click();
  const zona = vent.getByTestId('zona-asincronia').first();
  await expect(zona).toBeVisible();
  await expect(zona).toHaveAttribute('data-tipo', 'reverse-trigger');
  await zona.click();
  const spiega = vent.getByTestId('spiegazione-asincronia');
  await expect(spiega).toContainText('Reverse triggering');
  await expect(spiega).toContainText('Come si riconosce');

  // the director turns it off: gone
  await regia.getByTestId('opt-asinc-didattica').uncheck();
  await expect(regia.locator('[data-testid^="pill-teaching-"]')).toHaveCount(0);
  await expect(vent.getByTestId('badge-didattica')).toHaveCount(0);
  await expect(vent.getByTestId('zona-asincronia')).toHaveCount(0);
  expect(errors).toEqual([]);
});
