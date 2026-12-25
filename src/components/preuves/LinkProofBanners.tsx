import { NoticeBanner } from '@/components/ui/NoticeBanner';
import { cpamGroupLinkBannerMessage } from '@/display/cpamScreenDisplay';
import type { CpamRefGroup } from '@/domain/cpam/cpamMatching';
import type { ExtractedLine } from '@/types/preuve';
import { centsToEuroLabel } from '@/utils/money';

type Progress = {
  current: number;
  total: number;
  remainingToValidate: number;
};

export function LinkLotBanner({
  progress,
  hasMoreInBatch,
}: {
  progress: Progress | null;
  hasMoreInBatch: boolean;
}) {
  if (!progress || progress.total <= 1 || progress.remainingToValidate <= 0) {
    return null;
  }
  return (
    <NoticeBanner
      tone="info"
      title={`Lot multi-lignes · ${progress.current} / ${progress.total}`}
      message={
        hasMoreInBatch
          ? `Après ce choix (lier ou non), la validation enchaîne sur la ligne suivante du lot (${progress.remainingToValidate} restante(s)).`
          : 'Dernière ligne à valider de ce lot. Après ce choix, retour à Preuves.'
      }
    />
  );
}

type Props = {
  line: ExtractedLine;
  refGroup: CpamRefGroup | null;
  siblingCount: number;
  batchLineCount: number;
};

/** Bandeaux de contexte du rattachement : réf, montant payé. */
export function LinkProofBanners({
  line,
  refGroup,
  siblingCount,
  batchLineCount,
}: Props) {
  return (
    <>
      {refGroup && siblingCount > 0 ? (
        <NoticeBanner
          tone="info"
          title={
            refGroup.kind === 'pharmacie'
              ? `Même opération pharmacie (${siblingCount + 1} lignes)`
              : refGroup.kind === 'consultation'
                ? `Même opération consultation (${siblingCount + 1} lignes)`
                : `Même réf CPAM (${siblingCount + 1} lignes)`
          }
          message={cpamGroupLinkBannerMessage(refGroup, batchLineCount)}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      line.reference &&
      siblingCount === 0 ? (
        <NoticeBanner
          tone="info"
          title="Réf CPAM conservée pour le rapprochement"
          message={`Réf ${line.reference} sera enregistrée sur le soin. Quand un relevé CPAM avec la même réf arrivera, il pourra être proposé et lié automatiquement.`}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      line.amountCents != null &&
      line.amountCents > 0 ? (
        <NoticeBanner
          tone="info"
          title="Montant payé"
          message={`${centsToEuroLabel(line.amountCents)} sera reporté sur le soin (création ou rattachement).`}
        />
      ) : null}

      {line.proofType === 'paiement_soin' &&
      (line.amountCents == null || line.amountCents <= 0) ? (
        <NoticeBanner
          tone="warning"
          title="Montant payé manquant"
          message="Sans montant sur cette preuve, le soin ne sera pas marqué « Payé ». Revenez à la validation pour saisir le montant, ou créez le soin puis complétez-le."
        />
      ) : null}
    </>
  );
}
