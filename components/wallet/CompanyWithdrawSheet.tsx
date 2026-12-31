/** Retrait de l'argent de la société vers un numéro Mobile Money. */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FormSheet } from "@/components/shop-users/PartnerForms";
import { Chips } from "@/components/shop-users/ui";
import { FormInput } from "@/components/ui/FormInput";
import { PhoneField } from "@/components/ui/PhoneField";
import { withdrawCompany, type CompanyWallet, type Money } from "@/src/company-wallet";
import { friendlyError } from "@/src/errors";
import { formatMoney } from "@/src/format";
import { clearPaymentIdempotencyKey, paymentIdempotencyKey } from "@/src/pay-idempotency";
import { isValidContactPhone } from "@/src/phone";
import { showToast } from "@/src/toast";
import { useColors } from "@/src/use-colors";
import { RAIL_PROVIDERS, providerLabel, type RailProvider } from "@/src/wallet";

/** Même règle que le serveur : 5 $US ou 5 000 CDF. */
const MINIMUM: Record<string, number> = { USD: 500, CDF: 500_000 };

export function CompanyWithdrawSheet({
  wallet,
  balances,
  onClose,
  onDone,
}: {
  wallet: CompanyWallet;
  /** Devises avec de l'argent. */
  balances: Money[];
  onClose: () => void;
  onDone: () => void;
}) {
  const c = useColors();
  // L'opérateur n'envoie qu'en dollars et en francs congolais.
  const options = balances.filter((row) => MINIMUM[row.currency]);
  const [currency, setCurrency] = useState(options[0]?.currency ?? "USD");
  const [amount, setAmount] = useState("");
  const [provider, setProvider] = useState<RailProvider>("MPESA");
  const [phone, setPhone] = useState(wallet.phone ?? "");
  const [busy, setBusy] = useState(false);

  const available = options.find((row) => row.currency === currency)?.cents ?? 0;
  const value = Number.parseFloat(amount.replace(/\s/g, "").replace(",", "."));
  const cents = Number.isFinite(value) ? Math.round(value * 100) : 0;
  const fee = Math.floor((cents * wallet.withdrawFeeBps) / 10_000);
  const minimum = MINIMUM[currency] ?? 500;
  const problem =
    cents === 0
      ? null
      : cents < minimum
        ? `Minimum ${formatMoney(minimum, currency)}.`
        : cents > available
          ? `Le solde est de ${formatMoney(available, currency)}.`
          : null;
  const ready = cents > 0 && !problem && isValidContactPhone(phone);

  async function submit() {
    setBusy(true);
    const intent = `wdco:${wallet.company.id}:${cents}:${currency}:${provider}:${phone}`;
    try {
      const key = await paymentIdempotencyKey(intent);
      const res = await withdrawCompany(wallet.company.id, {
        amountCents: cents,
        currency,
        provider,
        phone,
        key,
      });
      await clearPaymentIdempotencyKey(intent);
      const sent = formatMoney(cents - fee, currency);
      showToast(
        res.withdrawal?.status === "PENDING" ? `Envoi de ${sent} en cours` : `Retrait de ${sent} enregistré`,
        "success",
      );
      onDone();
    } catch (error) {
      showToast(friendlyError(error, "Retrait impossible"), "error");
      setBusy(false);
    }
  }

  if (!options.length) {
    return (
      <FormSheet
        open
        title="Retirer"
        message="L’opérateur envoie l’argent en dollars ou en francs congolais. Ce solde n’est dans aucune des deux devises : contactez l’équipe Kuetu Shop."
        submitLabel="Compris"
        onClose={onClose}
        onSubmit={onClose}
      />
    );
  }

  return (
    <FormSheet
      open
      title="Retirer"
      message={`Solde de ${wallet.company.name} : ${formatMoney(available, currency)}`}
      submitLabel="Retirer"
      busy={busy}
      canSubmit={ready}
      dirty={Boolean(amount)}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {options.length > 1 ? (
        <Chips
          options={options.map((row) => ({ key: row.currency, label: formatMoney(row.cents, row.currency) }))}
          value={currency}
          onChange={setCurrency}
        />
      ) : null}
      <FormInput label="Somme à retirer" value={amount} onChangeText={setAmount} placeholder="0" keyboardType="decimal-pad" />
      <Text style={[styles.hint, { color: problem ? "#EF4444" : c.textMuted }]}>
        {problem ??
          (cents > 0
            ? fee > 0
              ? `Frais ${formatMoney(fee, currency)}. Vous recevez ${formatMoney(cents - fee, currency)}.`
              : `Vous recevez ${formatMoney(cents, currency)}.`
            : `Minimum ${formatMoney(minimum, currency)}.`)}
      </Text>
      <View style={styles.block}>
        <Text style={[styles.label, { color: c.textMuted }]}>Réseau Mobile Money</Text>
        <Chips
          options={RAIL_PROVIDERS.map((id) => ({ key: id, label: providerLabel(id) }))}
          value={provider}
          onChange={setProvider}
        />
      </View>
      <View style={styles.block}>
        <Text style={[styles.label, { color: c.textMuted }]}>Numéro qui reçoit l’argent</Text>
        <PhoneField value={phone} onChange={setPhone} palette={c} />
      </View>
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  block: { gap: 6 },
  label: { fontSize: 12, lineHeight: 16, fontWeight: "700" },
});
