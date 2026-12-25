import type {
  ExtractedLine,
  MutualLotPersistedLineFields,
  MutualLotRole,
} from '@/types/preuve';

const ROLES = new Set<MutualLotRole>(['parent', 'care']);

function optionalId(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function optionalRole(value: unknown): MutualLotRole | undefined {
  return typeof value === 'string' && ROLES.has(value as MutualLotRole)
    ? (value as MutualLotRole)
    : undefined;
}

/** Recopie uniquement un lot déjà éclaté. N’invente rien pour un ancien enregistrement. */
export function pickMutualLotPersistedLineFields(
  source: MutualLotPersistedLineFields | null | undefined,
): MutualLotPersistedLineFields {
  if (!source) {
    return {};
  }
  const mutualLotId = optionalId(source.mutualLotId);
  const mutualLotRole = optionalRole(source.mutualLotRole);
  if (!mutualLotId || !mutualLotRole) {
    return {};
  }
  return { mutualLotId, mutualLotRole };
}

export function isMutualLotParent(
  line: Pick<ExtractedLine, 'proofType' | 'mutualLotRole'>,
): boolean {
  return line.proofType === 'releve_mutuelle' && line.mutualLotRole === 'parent';
}

export function isMutualLotCare(
  line: Pick<ExtractedLine, 'proofType' | 'mutualLotRole'>,
): boolean {
  return line.proofType === 'releve_mutuelle' && line.mutualLotRole === 'care';
}

/** Soin à 0,00 € : visible dans le lot, sans virement attendu. */
export function isZeroMutualLotCare(
  line: Pick<ExtractedLine, 'proofType' | 'mutualLotRole' | 'amountCents'>,
): boolean {
  return isMutualLotCare(line) && (line.amountCents ?? 0) <= 0;
}
