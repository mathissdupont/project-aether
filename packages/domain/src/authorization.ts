import {DomainError} from './core';
export type Actor = { playerId: string; characterId: string | null; status: string | null };
export function authorize(actor: Actor, action: 'character.retire' | 'state.manage', resource: { ownerId?: string | null; stateId?: string }, context: { citizenStateIds?: string[]; grantedPermissions?: string[] } = {}) {
  if (!actor.characterId || actor.status !== 'active') throw new DomainError('ACTIVE_CHARACTER_REQUIRED', 'Aktif bir karakter gerekiyor.', 403);
  if (action === 'character.retire' && actor.playerId === resource.ownerId) return;
  if (action === 'state.manage' && resource.stateId && context.citizenStateIds?.includes(resource.stateId) && context.grantedPermissions?.includes(`state.manage:${resource.stateId}`)) return;
  throw new DomainError('FORBIDDEN', 'Bu işlem için yetkiniz yok.', 403);
}
