import { NoticeBanner } from '@/components/ui/NoticeBanner';

type Props = {
  partialImportMessage?: string;
  importNoticeText?: string;
  lowConfidenceMessage?: string;
  duplicateCount: number;
  duplicateSummary: string;
  cpamIncompleteNotice?: string;
};

/** Bandeaux d’import / doublon / relevé, avant l’en-tête de ligne. */
export function ValidationNotices({
  partialImportMessage,
  importNoticeText,
  lowConfidenceMessage,
  duplicateCount,
  duplicateSummary,
  cpamIncompleteNotice,
}: Props) {
  return (
    <>
      {partialImportMessage ? (
        <NoticeBanner
          tone="warning"
          title="Import partiel"
          message={partialImportMessage}
        />
      ) : null}

      {importNoticeText ? (
        <NoticeBanner
          tone="info"
          title="Tri de l’import"
          message={importNoticeText}
        />
      ) : null}

      {lowConfidenceMessage ? (
        <NoticeBanner
          tone="warning"
          title="Confiance basse"
          message={lowConfidenceMessage}
        />
      ) : null}

      {duplicateCount > 0 ? (
        <NoticeBanner
          tone="warning"
          title={`Doublon (${duplicateCount})`}
          message={`${duplicateSummary}. Ignorez, conservez, ou écartez.`}
        />
      ) : null}

      {cpamIncompleteNotice ? (
        <NoticeBanner
          tone="warning"
          title="Relevé incomplet"
          message={cpamIncompleteNotice}
        />
      ) : null}
    </>
  );
}

export function ValidationInformationNotice({
  visible,
}: {
  visible: boolean;
}) {
  if (!visible) {
    return null;
  }
  return (
    <NoticeBanner
      tone="info"
      title="Pour information"
      message="Cette ligne explique un acte déjà réglé, une retenue constatée, ou un règlement au professionnel. Elle ne se valide pas comme un remboursement reçu, et elle ne devient pas un virement."
    />
  );
}

/** Bandeaux de saisie, après le détail du calcul. */
export function ValidationFieldNotices({
  missingAmount,
  missingAmountIsPayment,
  missingCpamPaymentDate,
}: {
  missingAmount: boolean;
  missingAmountIsPayment: boolean;
  missingCpamPaymentDate: boolean;
}) {
  return (
    <>
      {missingAmount ? (
        <NoticeBanner
          tone="warning"
          title="Montant manquant"
          message={
            missingAmountIsPayment
              ? 'Saisissez le montant payé, sinon le soin restera non renseigné.'
              : 'Saisissez le montant si vous le connaissez.'
          }
        />
      ) : null}

      {missingCpamPaymentDate ? (
        <NoticeBanner
          tone="warning"
          title="Date du versement Ameli manquante"
          message="Saisissez la date du versement Ameli. Elle ne reprend pas la date de l’acte."
        />
      ) : null}
    </>
  );
}
