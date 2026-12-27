import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AA_TEXT, contrast } from '../src/lib/contrast';
import { SHOP_COLOURS, shopTone } from '../src/lib/shop-colours';
import { STORE_POLICIES } from '../src/lib/stores';

const DIR = 'store/brand-check';
const record = readdirSync(DIR).map((f) => readFileSync(`${DIR}/${f}`, 'utf8')).join('\n');

describe('the shops\u2019 colours', () => {
  it('names only shops in the table', () => {
    const known = new Set(STORE_POLICIES.map((s) => s.name));
    expect(Object.keys(SHOP_COLOURS).filter((n) => !known.has(n))).toEqual([]);
    expect(Object.keys(SHOP_COLOURS).length).toBeGreaterThan(50);
  });

  it.each(Object.entries(SHOP_COLOURS))('%s is the colour on record for it', (name, hex) => {
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(record).toContain(`| ${name} | ${hex} |`);
  });

  it.each(Object.keys(SHOP_COLOURS))('%s: its initials read on it', (name) => {
    const { ground, ink } = shopTone(name)!;
    expect(contrast(ink, ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('is found by any name the shop goes by, and claims nothing for the rest', () => {
    expect(shopTone('marks and spencer')).toEqual(shopTone('M&S'));
    expect(shopTone('M&S')).not.toBeNull();
    // In the table, with no colour on record.
    expect(shopTone('Argos')).toBeNull();
    expect(shopTone('Corner Shoes')).toBeNull();
  });
});
