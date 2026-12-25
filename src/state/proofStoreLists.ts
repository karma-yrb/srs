import type { BankTransfer } from '@/types/remboursement';

export function patchById<T extends { id: string }>(
  items: T[],
  id: string,
  patch: Partial<Omit<T, 'id'>>,
): T[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

export function removeById<T extends { id: string }>(items: T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

export function idsToRemove(ids: string[]): Set<string> {
  return new Set(ids.filter(Boolean));
}

export function removeByIds<T extends { id: string }>(
  items: T[],
  ids: Set<string>,
): T[] {
  return items.filter((item) => !ids.has(item.id));
}

export function stripReimbursementLinks(
  transfers: BankTransfer[],
  reimbursementIds: Set<string>,
): BankTransfer[] {
  return transfers.map((transfer) => ({
    ...transfer,
    linkedReimbursementIds: transfer.linkedReimbursementIds.filter(
      (id) => !reimbursementIds.has(id),
    ),
  }));
}
