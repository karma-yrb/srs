import type { ProofType } from '@/types/preuve';
import type { CareStatus } from '@/types/remboursement';

const STATUS_RANK: Record<CareStatus, number> = {
  paye: 1,
  cpam_annonce: 2,
  cpam_vire: 3,
  mutuelle_annonce: 4,
  mutuelle_vire: 5,
  clos: 6,
};

export function statusFromProofType(
  proofType: ProofType,
  bankSource?: 'cpam' | 'mutuelle' | 'autre' | 'inconnu',
): CareStatus {
  switch (proofType) {
    case 'paiement_soin':
      return 'paye';
    case 'releve_cpam':
      return 'cpam_annonce';
    case 'releve_mutuelle':
      return 'mutuelle_annonce';
    case 'virement_banque':
      if (bankSource === 'mutuelle') {
        return 'mutuelle_vire';
      }
      return 'cpam_vire';
  }
}

/** Ne recule jamais dans la timeline ; avance seulement si le nouveau statut est plus avancé. */
export function advanceCareStatus(
  current: CareStatus,
  next: CareStatus,
): CareStatus {
  return STATUS_RANK[next] > STATUS_RANK[current] ? next : current;
}

export function careStatusLabel(status: CareStatus): string {
  switch (status) {
    case 'paye':
      return 'Payé';
    case 'cpam_annonce':
      return 'CPAM annoncé';
    case 'cpam_vire':
      return 'CPAM viré';
    case 'mutuelle_annonce':
      return 'Mutuelle annoncée';
    case 'mutuelle_vire':
      return 'Mutuelle virée';
    case 'clos':
      return 'Clos';
  }
}
