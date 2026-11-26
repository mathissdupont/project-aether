import { describe, expect, it } from 'vitest';
import { ITEM_CATALOG, MAX_VALUE, moneyTransferInput, positiveUnits, sellOrderInput, stockTransferInput } from '@aether/shared/economy';
describe('exact integer economic commands', () => {
  it('accepts amounts above Number.MAX_SAFE_INTEGER without rounding', () => expect(positiveUnits.parse('9007199254740993')).toBe('9007199254740993'));
  it('accepts the PostgreSQL BIGINT ceiling', () => expect(positiveUnits.parse(MAX_VALUE.toString())).toBe(MAX_VALUE.toString()));
  for (const value of ['0','-1','1.5','1e6','NaN','Infinity','01',' 1','abc','9223372036854775808', 1, null]) it(`rejects noncanonical amount ${String(value)}`, () => expect(positiveUnits.safeParse(value).success).toBe(false));
  it('does not allow owner, balance or sender fields from clients', () => expect(moneyTransferInput.safeParse({ recipientId: ITEM_CATALOG[0].id, amount: '1', senderId: ITEM_CATALOG[1].id }).success).toBe(false));
  it('bounds a sale by its exact total price', () => {
    expect(sellOrderInput.safeParse({ itemId: ITEM_CATALOG[0].id, quantity: MAX_VALUE.toString(), unitPrice: '2' }).success).toBe(false);
    expect(sellOrderInput.safeParse({ itemId: ITEM_CATALOG[0].id, quantity: '3', unitPrice: '7' }).success).toBe(true);
  });
  it('invalid sale arithmetic produces a validation error, not a BigInt exception', () => expect(sellOrderInput.safeParse({ itemId: ITEM_CATALOG[0].id, quantity: 'abc', unitPrice: 'Infinity' }).success).toBe(false));
  it('rejects fractional stock quantities', () => expect(stockTransferInput.safeParse({ recipientId: ITEM_CATALOG[1].id, itemId: ITEM_CATALOG[0].id, quantity: '0.5' }).success).toBe(false));
});
