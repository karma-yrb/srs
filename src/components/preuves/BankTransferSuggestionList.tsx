import { Pressable, StyleSheet, Text, View } from "react-native";
import { CpamCalculationAccordion } from "@/components/preuves/CpamCalculationAccordion";
import { CpamDatesBlock } from "@/components/preuves/CpamDatesBlock";
import {
  buildCpamLotCalculation,
  datesForCpamLine,
} from "@/domain/cpamScreenDisplay";
import { MoreSuggestionsToggle } from "@/components/preuves/MoreSuggestionsToggle";
import {
  SUGGESTION_PROBABILITY_LABELS,
  type BankTransferSuggestion,
  type BankTransferSuggestionKind,
} from "@/domain/matchBankTransfer";
import { colors } from "@/theme/colors";
import type { ExtractedLine, ProofBatch } from "@/types/preuve";

type BankTransferSuggestionListProps = {
  suggestions: BankTransferSuggestion[];
  onConfirm: (suggestion: BankTransferSuggestion) => void;
  allLines?: ExtractedLine[];
  batches?: ProofBatch[];
  bankCreditDate?: string;
};

const KIND_LABELS: Record<BankTransferSuggestionKind, string> = {
  cpam_line: "Relevé CPAM",
  cpam_total: "Total de versement",
  cpam_ecart: "Écart à vérifier",
  mutuelle_line: "Remboursement mutuelle",
  mutuelle_total: "Remboursements mutuelle regroupés",
  mutuelle_unmatched: "Mutuelle",
  care_heuristic: "Soin (heuristique)",
  label: "Libellé probable",
};

/** Pistes visibles d’emblée : tout sauf les faibles, ou la meilleure s’il n’y a que ça. */
export function splitSuggestionsForDisplay<T extends { probability?: string }>(
  suggestions: T[],
): { visible: T[]; folded: T[] } {
  const strong = suggestions.filter((item) => item.probability !== "faible");
  if (strong.length > 0) {
    return {
      visible: strong,
      folded: suggestions.filter((item) => item.probability === "faible"),
    };
  }
  return { visible: suggestions.slice(0, 1), folded: suggestions.slice(1) };
}

/**
 * Suggestions de rattachement d’un virement reçu — choix humain, jamais
 * d’auto-lien. Classées, les moins probables repliées.
 */
export function BankTransferSuggestionList({
  suggestions,
  onConfirm,
  allLines = [],
  batches = [],
  bankCreditDate,
}: BankTransferSuggestionListProps) {
  if (suggestions.length === 0) {
    return null;
  }
  const { visible, folded } = splitSuggestionsForDisplay(suggestions);

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Suggestions de rattachement</Text>
      <Text style={styles.hint}>
        Classées par date et montant. Touchez une suggestion pour la confirmer :
        rien n’est lié tout seul.
      </Text>
      {visible.map(renderCard)}
      <MoreSuggestionsToggle count={folded.length}>
        {folded.map((item, index) => renderCard(item, visible.length + index))}
      </MoreSuggestionsToggle>
    </View>
  );

  function renderCard(item: BankTransferSuggestion, index: number) {
    const confirmable =
      item.confirmable !== false && item.kind !== "cpam_ecart";
    const lotLine =
      item.lotDate != null
        ? (allLines.find(
            (line) =>
              line.proofType === "releve_cpam" &&
              line.paymentDate === item.lotDate &&
              (item.lotAmountCents == null ||
                line.paymentTotalCents === item.lotAmountCents) &&
              line.role === "versement_assure",
          ) ??
          allLines.find(
            (line) =>
              line.proofType === "releve_cpam" &&
              line.paymentDate === item.lotDate,
          ))
        : undefined;
    const calculation =
      item.lotDate != null
        ? buildCpamLotCalculation({
            line: lotLine,
            paymentDate: item.lotDate,
            paymentTotalCents: item.lotAmountCents,
            allLines,
            batches,
          })
        : null;
    const dates = lotLine
      ? {
          ...datesForCpamLine({ line: lotLine }),
          bankCreditDate,
        }
      : item.lotDate || bankCreditDate
        ? {
            ameliPaymentDate: item.lotDate,
            bankCreditDate,
          }
        : {};
    const summary = (
      <>
        <Text style={styles.kind}>
          {KIND_LABELS[item.kind]}
          {item.probability
            ? ` · ${SUGGESTION_PROBABILITY_LABELS[item.probability]}`
            : ""}
        </Text>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.detail}>{item.detail}</Text>
        <CpamDatesBlock dates={dates} />
      </>
    );
    return (
      <View
        key={`${item.kind}-${item.title}-${index}`}
        style={[
          styles.card,
          item.probability === "faible" && styles.weakCard,
          !confirmable && styles.ecartCard,
        ]}
      >
        {confirmable ? (
          <Pressable
            onPress={() => onConfirm(item)}
            accessibilityRole="button"
            style={styles.press}
          >
            {summary}
          </Pressable>
        ) : (
          summary
        )}
        {calculation ? (
          <CpamCalculationAccordion calculation={calculation} />
        ) : null}
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  heading: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.iconBanque,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  card: {
    backgroundColor: colors.iconBanqueSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  weakCard: {
    backgroundColor: colors.surface,
    borderStyle: "dashed",
  },
  ecartCard: {
    backgroundColor: colors.warningSoft,
  },
  kind: {
    fontSize: 11,
    fontWeight: "700",
    color: colors.iconBanque,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.text,
  },
  detail: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
  },
  press: {
    gap: 4,
  },
});
