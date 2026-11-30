import { z } from 'zod';
export const MAX_VALUE = 9223372036854775807n;
export const positiveUnits = z.string().regex(/^[1-9][0-9]{0,18}$/, 'Pozitif tam sayı girin.').refine(s => /^[1-9][0-9]{0,18}$/.test(s) && BigInt(s) <= MAX_VALUE, 'Miktar sınırı aşıldı.');
export const moneyTransferInput = z.object({ recipientId: z.string().uuid(), amount: positiveUnits }).strict();
export const stockTransferInput = z.object({ recipientId: z.string().uuid(), itemId: z.string().uuid(), quantity: positiveUnits }).strict();
export const sellOrderInput = z.object({ itemId: z.string().uuid(), quantity: positiveUnits, unitPrice: positiveUnits }).strict().refine(v => /^[1-9][0-9]{0,18}$/.test(v.quantity) && /^[1-9][0-9]{0,18}$/.test(v.unitPrice) && BigInt(v.quantity) * BigInt(v.unitPrice) <= MAX_VALUE, 'Toplam tutar sınırı aşıldı.');
export type MoneyTransferInput = z.infer<typeof moneyTransferInput>;
export type StockTransferInput = z.infer<typeof stockTransferInput>;
export type SellOrderInput = z.infer<typeof sellOrderInput>;
export const ISSUANCE_ACCOUNT_ID = '20000000-0000-4000-8000-000000000001';
export const ITEM_CATALOG = [
  { code: 'grain', name: 'Tahıl' }, { code: 'wood', name: 'Odun' }, { code: 'stone', name: 'Taş' }, { code: 'iron-ore', name: 'Demir cevheri' },
  { code: 'metal', name: 'İşlenmiş metal' }, { code: 'fuel', name: 'Yakıt' }, { code: 'tool', name: 'Araç' }, { code: 'livestock', name: 'Hayvan' },
].map((item, i) => ({ ...item, id: `10000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}` }));
export type EconomyDto = {
  characterId: string; settlementId: string; balance: string; currency: 'birim';
  inventory: { itemId: string; name: string; quantity: string; reserved: string; available: string; incoming: string }[];
  history: { id: string; kind: string; delta: string; occurredAt: string; counterparty: string | null }[];
};
export type MarketOrderDto = { id: string;sellerOrganizationId?:string|null; sellerId: string; sellerName: string; isNpc: boolean; itemId: string; itemName: string; quantity: string; unitPrice: string; totalPrice: string; status: 'open' | 'filled' | 'cancelled'; createdAt: string };
export type MarketDto = { settlementId: string; orders: MarketOrderDto[]; myOrders: MarketOrderDto[];taxRateBps?:number };
export type EconomicResult = { characterId: string; transactionId?: string; orderId?: string; jobId?: string; deliveryId?:string;journeyId?:string;organizationId?:string;invitationId?:string;projectId?:string;applicationId?:string;meetingId?:string;endorsementId?:string;electionId?:string;proposalId?:string };
