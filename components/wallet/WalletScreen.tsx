import { safeBack } from "@/src/nav";
import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PhoneField } from "@/components/ui/PhoneField";
import { QrCode } from "@/components/ui/QrCode";
import { RefundDueBanner } from "@/components/wallet/RefundDueBanner";
import { api, apiPayment } from "@/src/api";
import { formatMoney } from "@/src/format";
import {
    clearPaymentIdempotencyKey,
    paymentIdempotencyKey,
} from "@/src/pay-idempotency";
import { composePhone, isValidContactPhone, splitPhone } from "@/src/phone";
import {
    DEFAULT_PUBLIC_FEES,
    type PublicFeeSettings,
} from "@/src/platform-fees";
import { APP_CURRENCIES, type AppCurrency } from "@/src/product-options";
import { useSession } from "@/src/session";
import { colors } from "@/src/theme";
import { showToast } from "@/src/toast";
import {
    RAIL_PROVIDERS,
    WALLET_BUCKETS,
    bucketHint,
    bucketLabel,
    depositFeeCents,
    emptyPots,
    parseWalletCurrency,
    providerLabel,
    txnLabel,
    walletCents,
    withdrawFeePct,
    type PayResult,
    type RailProvider,
    type WalletBalances,
    type WalletBucket,
    type WalletPots,
    type WalletTxn,
} from "@/src/wallet";
import { friendlyError } from "@/src/errors";

function moneyCents(raw: string) {
  const value = Number.parseFloat(raw.trim().replace(",", "."));
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

/** 5 $US, 5 000 CDF, 5 000 KW (même règle que le serveur). */
function minCashCents(currency: string) {
  return currency === "CDF" || currency === "KW" ? 500_000 : 500;
}

function minCashLabel(currency: string) {
  if (currency === "CDF") return "Minimum 5 000 CDF";
  if (currency === "KW") return "Minimum 5 000 KW";
  return "Minimum 5 $US";
}

type WithdrawResult = {
  withdrawal?: { status?: string };
};

type Recipient = {
  id: string;
  name: string;
  shopName: string | null;
  phoneMasked: string;
};

type WalletPayload = {
  wallet?: WalletBalances;
  pots?: Record<string, WalletPots>;
  displayCurrency?: string;
  transactions?: WalletTxn[];
  contacts?: { provider: RailProvider; phone: string }[];
  accountPhone?: string | null;
  fees?: PublicFeeSettings;
};

/** `withdrawOnly` : ancien solde d'un compte qui n'achète plus (partenaire). */
export function WalletScreen({ withdrawOnly = false }: { withdrawOnly?: boolean }) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const token = useSession((state) => state.token);
  const openAuth = useSession((state) => state.openAuth);
  const walletQuery = useQuery({
    queryKey: ["wallet", token ?? "guest"],
    enabled: Boolean(token),
    queryFn: () => api<WalletPayload>("/api/wallet"),
  });

  const wallet = walletQuery.data?.wallet;
  const displayCurrency = parseWalletCurrency(
    walletQuery.data?.displayCurrency ?? wallet?.currency,
  );
  const pots =
    walletQuery.data?.pots?.[displayCurrency] ??
    walletQuery.data?.pots?.USD ??
    emptyPots();
  const txns = walletQuery.data?.transactions ?? [];
  const fees = walletQuery.data?.fees ?? DEFAULT_PUBLIC_FEES;
  const contactsFromApi = useMemo(() => {
    const next: Record<RailProvider, string> = {
      MPESA: "",
      ORANGE: "",
      AIRTEL: "",
    };
    for (const row of walletQuery.data?.contacts ?? []) {
      if (row.provider in next) next[row.provider] = row.phone;
    }
    const account = walletQuery.data?.accountPhone ?? "";
    if (account && !next.MPESA && !next.ORANGE && !next.AIRTEL) {
      next.MPESA = account;
    }
    return next;
  }, [walletQuery.data]);
  const [phoneOverride, setPhoneOverride] = useState<Record<
    RailProvider,
    string
  > | null>(null);
  const phones = phoneOverride ?? contactsFromApi;
  const params = useLocalSearchParams<{ mode?: string }>();
  // Dépôt et retrait sont deux parcours séparés : un seul visible à la fois.
  const [mode, setMode] = useState<"deposit" | "withdraw">(() =>
    withdrawOnly || params.mode === "withdraw" ? "withdraw" : "deposit",
  );
  const [provider, setProvider] = useState<RailProvider>("MPESA");
  const [amount, setAmount] = useState("50");
  // La carte ne sert qu'à recharger ; le retrait reste sur Mobile Money.
  const [byCard, setByCard] = useState(false);
  const [cardPhoneInput, setCardPhoneInput] = useState<string | null>(null);
  // CinetPay exige un numéro même pour une carte : celui du compte par défaut.
  const cardPhone =
    cardPhoneInput ??
    (walletQuery.data?.accountPhone ||
      Object.values(phones).find((value) => value.trim()) ||
      "");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [currency, setCurrency] = useState<AppCurrency>("USD");
  const [bucket, setBucket] = useState<WalletBucket>("BUYER");
  const [payoutTo, setPayoutTo] = useState<"mine" | "other">("mine");
  const [otherPhone, setOtherPhone] = useState("");
  const [topUpFor, setTopUpFor] = useState<"me" | "someone">("me");
  const [recipientQuery, setRecipientQuery] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [picked, setPicked] = useState<Recipient | null>(null);
  const [payFromBalance, setPayFromBalance] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [ussdHint, setUssdHint] = useState<string | null>(null);
  // Page CinetPay du paiement en cours : à rouvrir, ou à faire scanner.
  const [payUrl, setPayUrl] = useState<string | null>(null);

  const payIntent = useMemo(
    () =>
      `deposit:${amount}:${currency}:${payFromBalance ? "balance" : byCard ? "CARD" : provider}:${topUpFor === "someone" ? (picked?.id ?? "") : "me"}`,
    [amount, byCard, currency, payFromBalance, picked?.id, provider, topUpFor],
  );

  useEffect(() => {
    if (topUpFor !== "someone" || picked) return;
    const q = recipientQuery.trim();
    if (q.length < 2) return;
    let cancel = false;
    const timer = setTimeout(() => {
      void api<{ recipients?: Recipient[] }>(
        `/api/wallet/recipients?q=${encodeURIComponent(q)}`,
      )
        .then((data) => {
          if (!cancel) setRecipients(data.recipients ?? []);
        })
        .catch(() => {
          if (!cancel) setRecipients([]);
        });
    }, 300);
    return () => {
      cancel = true;
      clearTimeout(timer);
    };
  }, [picked, recipientQuery, topUpFor]);

  async function refresh() {
    await queryClient.invalidateQueries({
      queryKey: ["wallet", token ?? "guest"],
    });
    await walletQuery.refetch();
  }

  async function saveContacts() {
    try {
      await api("/api/wallet/contacts", {
        method: "PUT",
        body: JSON.stringify({
          contacts: RAIL_PROVIDERS.filter((id) => phones[id].trim()).map(
            (id) => {
              const parts = splitPhone(phones[id]);
              return {
                provider: id,
                phone: composePhone(parts.country.dial, parts.national),
              };
            },
          ),
        }),
      });
      showToast("Numéros enregistrés", "success");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Enregistrement impossible",
        "error",
      );
    }
  }

  async function applyResult(json: PayResult, mode: "initiate" | "done") {
    if (json.status === "EXPIRED" || json.status === "REJECTED") {
      showToast("Paiement expiré ou refusé", "error");
      setPendingId(null);
      setPayUrl(null);
      setUssdHint(null);
      await clearPaymentIdempotencyKey(payIntent);
      await refresh();
      return;
    }
    if (mode === "initiate" && json.paymentUrl) {
      setPendingId(json.transactionId ?? null);
      setPayUrl(json.paymentUrl);
      const result = await WebBrowser.openBrowserAsync(json.paymentUrl);
      if (result.type === "dismiss" || result.type === "cancel") {
        await confirmDeposit(json.transactionId ?? pendingId);
        return;
      }
      await confirmDeposit(json.transactionId ?? null);
      return;
    }
    if (mode === "initiate" && json.status && json.status !== "POSTED") {
      setPendingId(json.transactionId ?? null);
      setUssdHint(json.ussdHint ?? null);
      showToast(
        json.ussdHint?.trim() || "Confirme le paiement CinetPay",
        "info",
      );
      return;
    }
    if (
      json.status === "POSTED" ||
      json.alreadyApplied ||
      json.alreadyConfirmed
    ) {
      showToast(
        topUpFor === "someone" ? "Recharge envoyée" : "Compte rechargé",
        "success",
      );
      setPendingId(null);
      setPayUrl(null);
      setUssdHint(null);
      await clearPaymentIdempotencyKey(payIntent);
      await refresh();
    }
  }

  // Payé depuis un autre téléphone : l'écran se met à jour tout seul.
  useEffect(() => {
    if (!payUrl || !pendingId) return;
    const timer = setInterval(() => {
      void (async () => {
        try {
          const json = await apiPayment<PayResult>("/api/wallet/deposit", {
            method: "POST",
            idempotencyKey: await paymentIdempotencyKey(payIntent),
            body: JSON.stringify({ action: "confirm", transactionId: pendingId }),
          });
          if (["POSTED", "REJECTED", "EXPIRED"].includes(json.status ?? "")) {
            await applyResult(json, "done");
          }
        } catch {
          // Réseau coupé : nouvel essai au tour suivant.
        }
      })();
    }, 5000);
    return () => clearInterval(timer);
    // applyResult est recréée à chaque rendu : l'ajouter relancerait le minuteur sans fin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payUrl, pendingId, payIntent]);

  async function confirmDeposit(transactionId: string | null) {
    const txnId = transactionId ?? pendingId;
    if (!txnId) {
      await refresh();
      return;
    }
    try {
      const json = await apiPayment<PayResult>("/api/wallet/deposit", {
        method: "POST",
        idempotencyKey: await paymentIdempotencyKey(payIntent),
        body: JSON.stringify({ action: "confirm", transactionId: txnId }),
      });
      await applyResult(json, "done");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Confirmation impossible",
        "error",
      );
      await refresh();
    }
  }

  async function deposit() {
    if (topUpFor === "someone" && !picked) {
      showToast("Choisis la personne", "error");
      return;
    }
    const cents = Math.round(Number.parseFloat(amount.replace(",", ".")) * 100);
    if (!Number.isFinite(cents) || cents < minCashCents(currency)) {
      showToast(minCashLabel(currency), "error");
      return;
    }
    if (topUpFor === "someone" && payFromBalance) {
      setBusy(true);
      try {
        const key = await paymentIdempotencyKey(payIntent);
        await apiPayment("/api/wallet/transfer", {
          method: "POST",
          idempotencyKey: key,
          pin: { title: `Envoyer à ${picked?.name ?? "ton bénéficiaire"}`, amounts: [{ currency, cents }] },
          body: JSON.stringify({
            amountCents: cents,
            currency,
            beneficiaryUserId: picked?.id,
            idempotencyKey: key,
          }),
        });
        await clearPaymentIdempotencyKey(payIntent);
        showToast("Transfert effectué", "success");
        await refresh();
      } catch (cause) {
        showToast(
          cause instanceof Error ? friendlyError(cause) : "Transfert impossible",
          "error",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    const parts = splitPhone(byCard ? cardPhone : phones[provider]);
    const e164 = composePhone(parts.country.dial, parts.national);
    if (!isValidContactPhone(e164)) {
      showToast(
        byCard ? "Indique ton numéro de téléphone" : "Enregistre un numéro Mobile Money",
        "error",
      );
      return;
    }
    setBusy(true);
    try {
      const key = await paymentIdempotencyKey(payIntent);
      const json = await apiPayment<PayResult>("/api/wallet/deposit", {
        method: "POST",
        idempotencyKey: key,
        pin: { title: "Confirmer la recharge", amounts: [{ currency, cents }] },
        body: JSON.stringify({
          action: "initiate",
          provider: byCard ? "CARD" : provider,
          phone: e164,
          amountCents: cents,
          currency,
          beneficiaryUserId: topUpFor === "someone" ? picked?.id : undefined,
          idempotencyKey: key,
        }),
      });
      await applyResult(json, "initiate");
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Recharge impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  const withdrawGross = moneyCents(withdrawAmount);
  const activeWithdrawPct =
    payoutTo === "other" ? fees.transferExternalFeePct : fees.withdrawFeePct;
  const activeCinetPct =
    payoutTo === "other"
      ? fees.transferExternalCinetPayPct
      : fees.withdrawCinetPayPct;
  const withdrawFee =
    withdrawGross == null
      ? 0
      : Math.floor(
          (withdrawGross * withdrawFeePct(bucket, activeWithdrawPct)) / 100,
        );
  const withdrawNet =
    withdrawGross == null ? 0 : Math.max(0, withdrawGross - withdrawFee);
  const depositGross = moneyCents(amount);
  const depositFee =
    depositGross == null || payFromBalance
      ? payFromBalance && depositGross != null
        ? depositFeeCents(depositGross, fees.transferInternalFeePct)
        : 0
      : depositFeeCents(depositGross, fees.depositFeePct);
  const depositCredit =
    depositGross == null ? 0 : Math.max(0, depositGross - depositFee);

  async function withdraw() {
    if (payoutTo === "other" && !otherPhone.trim()) {
      showToast("Précise le numéro du transfert", "error");
      return;
    }
    const phone =
      payoutTo === "other"
        ? otherPhone
        : phones[provider] ||
          Object.values(phones).find((value) => value.trim());
    if (!phone) {
      showToast("Choisis le réseau CinetPay et le numéro", "error");
      return;
    }
    if (displayCurrency === "KW") {
      showToast("CinetPay envoie le fond en $US ou en CDF", "error");
      return;
    }
    const available = pots[bucket];
    if (available <= 0) {
      showToast("Ce fond est vide", "error");
      return;
    }
    const gross = moneyCents(withdrawAmount);
    if (gross == null || gross <= 0) {
      showToast("Indique la somme à retirer", "error");
      return;
    }
    if (gross > available) {
      showToast("Cette somme dépasse le fond", "error");
      return;
    }
    if (gross < minCashCents(displayCurrency)) {
      showToast(minCashLabel(displayCurrency), "error");
      return;
    }
    const parts = splitPhone(phone);
    const e164 = composePhone(parts.country.dial, parts.national);
    if (!isValidContactPhone(e164)) {
      showToast("Numéro Mobile Money invalide", "error");
      return;
    }
    setBusy(true);
    const feePct =
      payoutTo === "other" ? fees.transferExternalFeePct : fees.withdrawFeePct;
    const fee = Math.floor((gross * withdrawFeePct(bucket, feePct)) / 100);
    const net = gross - fee;
    const intent = `withdraw:${bucket}:${gross}:${displayCurrency}:${e164}:${payoutTo}`;
    try {
      const key = await paymentIdempotencyKey(intent);
      const json = await apiPayment<WithdrawResult>("/api/wallet/withdraw", {
        method: "POST",
        idempotencyKey: key,
        replayScope: "WITHDRAW",
        pin: { title: `Retrait vers ${e164}`, amounts: [{ currency: displayCurrency, cents: gross }] },
        body: JSON.stringify({
          bucket,
          amountCents: gross,
          currency: displayCurrency,
          provider,
          phone: e164,
          purpose: payoutTo === "other" ? "TRANSFER_EXTERNAL" : "WITHDRAW",
          idempotencyKey: key,
        }),
      });
      await clearPaymentIdempotencyKey(intent);
      const sent = formatMoney(net, displayCurrency);
      showToast(
        json.withdrawal?.status === "PENDING"
          ? payoutTo === "other"
            ? `CinetPay transfère ${sent}`
            : `CinetPay envoie ${sent}`
          : payoutTo === "other"
            ? `Transfert de ${sent} enregistré`
            : `Retrait de ${sent} enregistré`,
        "success",
      );
      setWithdrawAmount("");
      if (payoutTo === "other") setOtherPhone("");
      await refresh();
    } catch (cause) {
      showToast(
        cause instanceof Error ? friendlyError(cause) : "Retrait impossible",
        "error",
      );
    } finally {
      setBusy(false);
    }
  }

  const isDeposit = mode === "deposit";
  const sendToBalance = topUpFor === "someone" && payFromBalance;
  const quick = QUICK_AMOUNTS[currency] ?? QUICK_AMOUNTS.USD;
  const withdrawOk =
    withdrawGross != null &&
    withdrawGross >= minCashCents(displayCurrency) &&
    withdrawGross <= pots[bucket];
  const depositOk =
    depositGross != null &&
    depositGross >= minCashCents(currency) &&
    (topUpFor === "me" || Boolean(picked));

  return (
    <ScrollView
      style={styles.wrap}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: insets.bottom + 32,
        paddingHorizontal: 16,
        gap: 14,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <Pressable
          accessibilityLabel="Retour"
          onPress={() => safeBack()}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color="#fff" />
        </Pressable>
        <Text style={styles.title}>Portefeuille</Text>
        <View style={styles.back} />
      </View>

      {!token ? (
        <Pressable style={styles.primary} onPress={openAuth}>
          <Text style={styles.primaryText}>Se connecter</Text>
        </Pressable>
      ) : walletQuery.isLoading ? (
        <ActivityIndicator color={colors.emerald} />
      ) : (
        <>
          <RefundDueBanner />
          {/* ── Solde ─────────────────────────────────────────── */}
          <View style={styles.balanceCard}>
            <Text style={styles.kicker}>Solde disponible</Text>
            <Text style={styles.balance}>
              {formatMoney(walletCents(wallet, displayCurrency), displayCurrency)}
            </Text>
            <View style={styles.rowWrap}>
              {APP_CURRENCIES.filter((code) => code !== displayCurrency).map(
                (code) => (
                  <View key={code} style={styles.chip}>
                    <Text style={styles.chipText}>
                      {formatMoney(walletCents(wallet, code), code)}
                    </Text>
                  </View>
                ),
              )}
            </View>
            <View style={styles.potsSummary}>
              {WALLET_BUCKETS.map((item) => (
                <View key={item} style={styles.potMini}>
                  <Text style={styles.potLabel}>{bucketLabel(item)}</Text>
                  <Text style={styles.potValue} numberOfLines={1}>
                    {formatMoney(pots[item], displayCurrency)}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            style={styles.pinRow}
            onPress={() => router.push("/profile/wallet-pin" as Href)}
          >
            <Ionicons name="keypad" size={18} color={colors.emerald} />
            <Text style={styles.pinRowText}>Code PIN du portefeuille</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>

          {/* ── Choix de l'opération : jamais les deux à la fois ── */}
          {withdrawOnly ? null : (
            <View style={styles.modeRow} accessibilityRole="tablist">
              <ModeTab
                on={isDeposit}
                icon="arrow-down"
                label="Déposer"
                sub="Ajouter de l'argent"
                color={ORANGE}
                onPress={() => setMode("deposit")}
              />
              <ModeTab
                on={!isDeposit}
                icon="arrow-up"
                label="Retirer"
                sub="Vers Mobile Money"
                color={colors.emerald}
                onPress={() => setMode("withdraw")}
              />
            </View>
          )}

          {isDeposit ? (
            <View style={[styles.panel, { borderColor: `${ORANGE}55` }]}>
              <PanelHeader
                icon="arrow-down-circle"
                color={ORANGE}
                title="Déposer de l'argent"
                sub="L’argent arrive dans tes Recharges, prêt pour tes achats."
              />

              <Step n={1} title="Pour qui ?" />
              <View style={styles.choiceRow}>
                <Choice
                  on={topUpFor === "me"}
                  label="Mon compte"
                  icon="person"
                  onPress={() => {
                    setTopUpFor("me");
                    setPayFromBalance(false);
                    setRecipients([]);
                  }}
                />
                <Choice
                  on={topUpFor === "someone"}
                  label="Autre compte"
                  icon="people"
                  onPress={() => setTopUpFor("someone")}
                />
              </View>
              {topUpFor === "someone" ? (
                picked ? (
                  <View style={styles.pickedRow}>
                    <Ionicons name="person-circle" size={28} color={ORANGE} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.recipientName} numberOfLines={1}>
                        {picked.shopName ? `${picked.shopName} · ` : ""}
                        {picked.name}
                      </Text>
                      <Text style={styles.hint}>{picked.phoneMasked}</Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        setPicked(null);
                        setRecipientQuery("");
                      }}
                      hitSlop={8}
                    >
                      <Text style={styles.link}>Changer</Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <TextInput
                      value={recipientQuery}
                      onChangeText={(value) => {
                        setRecipientQuery(value);
                        setPicked(null);
                        if (value.trim().length < 2) setRecipients([]);
                      }}
                      placeholder="Nom, boutique ou numéro"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={styles.input}
                    />
                    {recipients.map((person) => (
                      <Pressable
                        key={person.id}
                        onPress={() => setPicked(person)}
                        style={styles.recipient}
                      >
                        <Text style={styles.recipientName} numberOfLines={1}>
                          {person.shopName
                            ? `${person.shopName} · ${person.name}`
                            : person.name}
                        </Text>
                        <Text style={styles.hint}>{person.phoneMasked}</Text>
                      </Pressable>
                    ))}
                  </>
                )
              ) : null}

              <Step n={2} title="Montant" />
              <View style={styles.amountRow}>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  style={[styles.input, styles.amountInput]}
                />
                <View style={styles.segment}>
                  {APP_CURRENCIES.filter((code) => code !== "KW").map((code) => (
                    <Pressable
                      key={code}
                      onPress={() => setCurrency(code)}
                      style={[styles.segBtn, currency === code && styles.segOn]}
                    >
                      <Text style={styles.segText}>{code}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.rowWrap}>
                {quick.map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setAmount(String(value))}
                    style={[
                      styles.quick,
                      amount === String(value) && styles.quickOn,
                    ]}
                  >
                    <Text style={styles.quickText}>
                      {formatMoney(value * 100, currency).replace(",00", "")}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Step n={3} title="Déposer avec" />
              {topUpFor === "someone" ? (
                <View style={styles.choiceRow}>
                  <Choice
                    on={!payFromBalance}
                    label="Mobile Money / Carte"
                    icon="phone-portrait"
                    onPress={() => setPayFromBalance(false)}
                  />
                  <Choice
                    on={payFromBalance}
                    label="Mon solde"
                    icon="wallet"
                    onPress={() => setPayFromBalance(true)}
                  />
                </View>
              ) : null}
              {!sendToBalance ? (
                <ProviderPicker
                  provider={provider}
                  onProvider={(next) => {
                    setByCard(false);
                    setProvider(next);
                  }}
                  card={{ on: byCard, onPress: () => setByCard(true) }}
                  phone={byCard ? cardPhone : phones[provider]}
                  onPhone={(value) =>
                    byCard
                      ? setCardPhoneInput(value)
                      : setPhoneOverride({ ...phones, [provider]: value })
                  }
                  onSave={byCard ? undefined : () => void saveContacts()}
                  placeholder={byCard ? "Ton numéro de téléphone" : "Numéro à débiter"}
                />
              ) : null}

              {depositGross != null && depositGross > 0 ? (
                <Summary
                  rows={[
                    {
                      label: sendToBalance ? "Débité de ton solde" : "Tu paies",
                      value: formatMoney(depositGross, currency),
                    },
                    {
                      label: `Frais ${sendToBalance ? fees.transferInternalFeePct : fees.depositFeePct} %`,
                      value:
                        depositFee > 0
                          ? `− ${formatMoney(depositFee, currency)}`
                          : "Gratuit",
                    },
                    {
                      label:
                        topUpFor === "someone"
                          ? "Crédité au destinataire"
                          : "Crédité sur ton solde",
                      value: formatMoney(depositCredit, currency),
                      strong: true,
                    },
                  ]}
                  color={ORANGE}
                />
              ) : null}

              {ussdHint ? (
                <View style={styles.ussdBox}>
                  <Ionicons name="phone-portrait" size={16} color={ORANGE} />
                  <Text style={styles.ussd}>{ussdHint}</Text>
                </View>
              ) : null}
              <Pressable
                style={[
                  styles.cta,
                  { backgroundColor: ORANGE },
                  (busy || !depositOk) && { opacity: 0.5 },
                ]}
                disabled={busy}
                onPress={() => void deposit()}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <>
                    <Ionicons name="arrow-down" size={18} color="#fff" />
                    <Text style={styles.ctaText}>
                      {sendToBalance
                        ? "Envoyer depuis mon solde"
                        : depositGross
                          ? `Déposer ${formatMoney(depositGross, currency)}`
                          : "Déposer"}
                    </Text>
                  </>
                )}
              </Pressable>
              {pendingId && payUrl ? (
                <View style={styles.qrBox}>
                  <QrCode value={payUrl} size={200} accessibilityLabel="Code QR du paiement" />
                  <Text style={styles.qrHint}>
                    Fais scanner ce code par un autre téléphone pour payer.
                  </Text>
                  <Pressable onPress={() => void WebBrowser.openBrowserAsync(payUrl)} hitSlop={8}>
                    <Text style={styles.link}>Rouvrir la page de paiement</Text>
                  </Pressable>
                </View>
              ) : null}
              {pendingId ? (
                <Pressable
                  onPress={() => void confirmDeposit(pendingId)}
                  style={styles.secondary}
                >
                  <Text style={styles.link}>J’ai payé — vérifier</Text>
                </Pressable>
              ) : null}
              <Text style={styles.footnote}>
                {minCashLabel(currency)} · paiement sécurisé CinetPay
              </Text>
            </View>
          ) : (
            <View style={[styles.panel, { borderColor: `${colors.emerald}55` }]}>
              <PanelHeader
                icon="arrow-up-circle"
                color={colors.emerald}
                title="Retirer de l'argent"
                sub="Choisis l’argent à retirer : il part sur un numéro Mobile Money."
              />

              <Step n={1} title="Quel argent retirer ?" />
              <View style={styles.pots}>
                {WALLET_BUCKETS.map((item) => {
                  const on = bucket === item;
                  return (
                    <Pressable
                      key={item}
                      onPress={() => setBucket(item)}
                      style={[styles.pot, on && styles.potOn]}
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={styles.potLabel}>{bucketLabel(item)}</Text>
                      <Text style={styles.potValue} numberOfLines={1}>
                        {formatMoney(pots[item], displayCurrency)}
                      </Text>
                      <Text style={styles.potHint} numberOfLines={2}>
                        {bucketHint(item)}
                      </Text>
                      <Text style={styles.potFee}>
                        {withdrawFeePct(item, fees.withdrawFeePct) > 0
                          ? `frais ${withdrawFeePct(item, fees.withdrawFeePct)} %`
                          : "sans frais"}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Step n={2} title="Montant" />
              <View style={styles.amountRow}>
                <TextInput
                  value={withdrawAmount}
                  onChangeText={setWithdrawAmount}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  style={[styles.input, styles.amountInput]}
                />
                <Pressable
                  onPress={() =>
                    setWithdrawAmount(
                      pots[bucket] > 0
                        ? (pots[bucket] / 100).toFixed(2).replace(".", ",")
                        : "",
                    )
                  }
                  style={styles.maxBtn}
                >
                  <Text style={styles.maxText}>Max</Text>
                </Pressable>
              </View>
              <Text
                style={[
                  styles.hint,
                  withdrawGross != null &&
                    withdrawGross > pots[bucket] && { color: "#FF453A" },
                ]}
              >
                Disponible : {formatMoney(pots[bucket], displayCurrency)} ·{" "}
                {minCashLabel(displayCurrency)}
              </Text>

              <Step n={3} title="Vers quel numéro ?" />
              <View style={styles.choiceRow}>
                <Choice
                  on={payoutTo === "mine"}
                  label="Mon numéro"
                  icon="person"
                  onPress={() => setPayoutTo("mine")}
                />
                <Choice
                  on={payoutTo === "other"}
                  label="Autre numéro"
                  icon="send"
                  onPress={() => setPayoutTo("other")}
                />
              </View>
              {payoutTo === "mine" ? (
                <ProviderPicker
                  provider={provider}
                  onProvider={setProvider}
                  phone={phones[provider]}
                  onPhone={(value) =>
                    setPhoneOverride({ ...phones, [provider]: value })
                  }
                  onSave={() => void saveContacts()}
                  placeholder="Mon numéro Mobile Money"
                />
              ) : (
                <ProviderPicker
                  provider={provider}
                  onProvider={setProvider}
                  phone={otherPhone}
                  onPhone={setOtherPhone}
                  placeholder="Numéro du bénéficiaire"
                />
              )}

              {withdrawGross != null && withdrawGross > 0 ? (
                <Summary
                  rows={[
                    {
                      label: `Retiré de tes ${bucketLabel(bucket)}`,
                      value: formatMoney(withdrawGross, displayCurrency),
                    },
                    {
                      label: `Frais ${withdrawFeePct(bucket, activeWithdrawPct)} % (dont CinetPay ${activeCinetPct} %)`,
                      value:
                        withdrawFee > 0
                          ? `− ${formatMoney(withdrawFee, displayCurrency)}`
                          : "Gratuit",
                    },
                    {
                      label:
                        payoutTo === "other"
                          ? "Le bénéficiaire reçoit"
                          : "Tu reçois",
                      value: formatMoney(withdrawNet, displayCurrency),
                      strong: true,
                    },
                  ]}
                  color={colors.emerald}
                />
              ) : null}

              <Pressable
                style={[
                  styles.cta,
                  { backgroundColor: colors.emerald },
                  (busy || !withdrawOk) && { opacity: 0.5 },
                ]}
                disabled={busy}
                onPress={() => void withdraw()}
              >
                {busy ? (
                  <ActivityIndicator color="#04281c" />
                ) : (
                  <>
                    <Ionicons name="arrow-up" size={18} color="#04281c" />
                    <Text style={[styles.ctaText, { color: "#04281c" }]}>
                      {withdrawGross
                        ? `${payoutTo === "other" ? "Transférer" : "Retirer"} ${formatMoney(withdrawGross, displayCurrency)}`
                        : payoutTo === "other"
                          ? "Transférer"
                          : "Retirer"}
                    </Text>
                  </>
                )}
              </Pressable>
              <Text style={styles.footnote}>
                {payoutTo === "other"
                  ? "Transfert hors ShipShop — facturé comme un retrait."
                  : "Envoyé par CinetPay sur ton numéro, sans conversion."}
              </Text>
            </View>
          )}

          {/* ── Historique ─────────────────────────────────────── */}
          <Text style={styles.section}>Mouvements</Text>
          {txns.length === 0 ? (
            <Text style={styles.hint}>Aucun mouvement pour l’instant.</Text>
          ) : (
            <View style={styles.txnList}>
              {txns.slice(0, 20).map((row) => {
                const dir = txnDirection(row.type, row.amountCents);
                const tint = dir === "in" ? colors.emerald : "#fff";
                return (
                  <View key={row.id} style={styles.txn}>
                    <View
                      style={[
                        styles.txnIcon,
                        {
                          backgroundColor:
                            dir === "in"
                              ? `${colors.emerald}22`
                              : "rgba(255,255,255,0.08)",
                        },
                      ]}
                    >
                      <Ionicons
                        name={dir === "in" ? "arrow-down" : "arrow-up"}
                        size={16}
                        color={tint}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.txnTitle}>{txnLabel(row)}</Text>
                      <Text style={styles.txnMeta}>
                        {providerLabel(row.provider)} · {statusLabel(row.status)}
                      </Text>
                    </View>
                    <Text style={[styles.txnAmount, { color: tint }]}>
                      {dir === "in" ? "+" : "−"}
                      {formatMoney(
                        Math.abs(row.amountCents),
                        row.currency ?? displayCurrency,
                      )}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const ORANGE = "#FF7A00";

const QUICK_AMOUNTS: Record<string, number[]> = {
  USD: [10, 25, 50, 100],
  CDF: [5000, 10000, 25000, 50000],
};

const INBOUND = new Set(["DEPOSIT", "REFUND", "TRANSFER_IN"]);
const OUTBOUND = new Set(["PURCHASE", "WITHDRAWAL", "TRANSFER_OUT"]);

function txnDirection(type: string, cents: number): "in" | "out" {
  if (INBOUND.has(type)) return "in";
  if (OUTBOUND.has(type)) return "out";
  return cents >= 0 ? "in" : "out";
}

function statusLabel(status: string) {
  if (status === "POSTED" || status === "SUCCESS") return "Confirmé";
  if (status === "PENDING") return "En attente";
  if (status === "EXPIRED") return "Expiré";
  if (status === "REJECTED" || status === "FAILED") return "Refusé";
  return status;
}

function ModeTab({
  on,
  icon,
  label,
  sub,
  color,
  onPress,
}: {
  on: boolean;
  icon: "arrow-down" | "arrow-up";
  label: string;
  sub: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[
        styles.modeTab,
        on && { borderColor: color, backgroundColor: `${color}1F` },
      ]}
    >
      <View
        style={[
          styles.modeIcon,
          { backgroundColor: on ? color : "rgba(255,255,255,0.08)" },
        ]}
      >
        <Ionicons name={icon} size={18} color={on ? "#000" : "#fff"} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.modeLabel, on && { color }]}>{label}</Text>
        <Text style={styles.modeSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );
}

function PanelHeader({
  icon,
  color,
  title,
  sub,
}: {
  icon: "arrow-down-circle" | "arrow-up-circle";
  color: string;
  title: string;
  sub: string;
}) {
  return (
    <View style={styles.panelHead}>
      <Ionicons name={icon} size={26} color={color} />
      <View style={{ flex: 1 }}>
        <Text style={styles.panelTitle}>{title}</Text>
        <Text style={styles.hint}>{sub}</Text>
      </View>
    </View>
  );
}

function Step({ n, title }: { n: number; title: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepDot}>
        <Text style={styles.stepNum}>{n}</Text>
      </View>
      <Text style={styles.stepTitle}>{title}</Text>
    </View>
  );
}

function Choice({
  on,
  label,
  icon,
  onPress,
}: {
  on: boolean;
  label: string;
  icon: "person" | "people" | "phone-portrait" | "wallet" | "send";
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.choice, on && styles.choiceOn]}
      accessibilityState={{ selected: on }}
    >
      <Ionicons name={icon} size={16} color={on ? "#000" : "#fff"} />
      <Text style={[styles.choiceText, on && { color: "#000" }]}>{label}</Text>
    </Pressable>
  );
}

function ProviderPicker({
  provider,
  onProvider,
  phone,
  onPhone,
  onSave,
  placeholder,
  card,
}: {
  provider: RailProvider;
  onProvider: (next: RailProvider) => void;
  phone: string;
  onPhone: (value: string) => void;
  onSave?: () => void;
  placeholder: string;
  /** Visa / Mastercard, proposé à la recharge seulement. */
  card?: { on: boolean; onPress: () => void };
}) {
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.segment}>
        {RAIL_PROVIDERS.map((id) => (
          <Pressable
            key={id}
            onPress={() => onProvider(id)}
            style={[styles.segBtn, { flex: 1 }, !card?.on && provider === id && styles.segOn]}
          >
            <Text style={styles.segText}>{providerLabel(id)}</Text>
          </Pressable>
        ))}
      </View>
      {card ? (
        <View style={styles.segment}>
          <Pressable
            onPress={card.onPress}
            style={[styles.segBtn, { flex: 1 }, card.on && styles.segOn]}
          >
            <Text style={styles.segText}>Carte Visa / Mastercard (prépayée aussi)</Text>
          </Pressable>
        </View>
      ) : null}
      <PhoneField value={phone} onChange={onPhone} placeholder={placeholder} />
      {onSave ? (
        <Pressable onPress={onSave} hitSlop={6}>
          <Text style={styles.link}>Enregistrer ce numéro</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Summary({
  rows,
  color,
}: {
  rows: { label: string; value: string; strong?: boolean }[];
  color: string;
}) {
  return (
    <View style={styles.summary}>
      {rows.map((row) => (
        <View
          key={row.label}
          style={[styles.sumRow, row.strong && styles.sumStrongRow]}
        >
          <Text style={[styles.sumLabel, row.strong && { color: "#fff" }]}>
            {row.label}
          </Text>
          <Text
            style={[
              styles.sumValue,
              row.strong && { color, fontSize: 17, fontWeight: "900" },
            ]}
          >
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  qrBox: { alignItems: "center", gap: 10, paddingVertical: 8 },
  qrHint: { color: "rgba(255,255,255,0.7)", fontSize: 13, textAlign: "center" },
  wrap: { flex: 1, backgroundColor: colors.background },
  topBar: { flexDirection: "row", alignItems: "center" },
  back: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flex: 1,
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  pinRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.card,
  },
  pinRowText: { flex: 1, color: colors.text, fontWeight: "700", fontSize: 14 },
  balanceCard: {
    borderRadius: 24,
    padding: 18,
    gap: 8,
    backgroundColor: colors.card,
  },
  kicker: { color: colors.muted, fontWeight: "700", fontSize: 13 },
  balance: { color: "#fff", fontSize: 34, fontWeight: "900" },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { color: "rgba(255,255,255,0.8)", fontSize: 11, fontWeight: "700" },
  potsSummary: {
    flexDirection: "row",
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.12)",
  },
  potMini: { flex: 1, gap: 2 },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  modeRow: { flexDirection: "row", gap: 10 },
  modeTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 12,
  },
  modeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  modeLabel: { color: "#fff", fontSize: 16, fontWeight: "900" },
  modeSub: { color: colors.muted, fontSize: 11, marginTop: 1 },
  panel: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  panelTitle: { color: "#fff", fontSize: 17, fontWeight: "900" },
  step: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNum: { color: "#fff", fontSize: 12, fontWeight: "900" },
  stepTitle: { color: "#fff", fontWeight: "800", fontSize: 14 },
  pots: { flexDirection: "row", gap: 8 },
  pot: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.12)",
    padding: 10,
    gap: 3,
  },
  potOn: {
    borderColor: colors.emerald,
    backgroundColor: `${colors.emerald}1A`,
  },
  potLabel: { color: colors.muted, fontSize: 11, fontWeight: "700" },
  potValue: { color: "#fff", fontWeight: "900", fontSize: 13 },
  potFee: { color: "#fcd34d", fontSize: 10, fontWeight: "700" },
  potHint: { color: colors.muted, fontSize: 10, lineHeight: 13 },
  section: { color: "#fff", fontWeight: "900", fontSize: 16, marginTop: 8 },
  choiceRow: { flexDirection: "row", gap: 8 },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 8,
  },
  choiceOn: { backgroundColor: "#fff" },
  choiceText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  recipient: {
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(127,127,140,0.22)",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pickedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    padding: 10,
    backgroundColor: "rgba(255,122,0,0.1)",
  },
  recipientName: { color: "#fff", fontWeight: "700" },
  input: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 14,
    color: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  amountRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  amountInput: {
    flex: 1,
    flexBasis: 0,
    minWidth: 0,
    width: 0,
    fontSize: 22,
    fontWeight: "900",
  },
  segment: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 3,
    gap: 3,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  segBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segOn: { backgroundColor: "rgba(255,255,255,0.18)" },
  segText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  quick: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickOn: { borderColor: ORANGE, backgroundColor: "rgba(255,122,0,0.15)" },
  quickText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  maxBtn: {
    minHeight: 50,
    paddingHorizontal: 16,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: `${colors.emerald}22`,
  },
  maxText: { color: colors.emerald, fontWeight: "900" },
  summary: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
    marginTop: 6,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  sumRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  sumStrongRow: {
    paddingTop: 8,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.15)",
  },
  sumLabel: { color: colors.muted, fontSize: 13, flex: 1 },
  sumValue: { color: "#fff", fontSize: 13, fontWeight: "700" },
  ussdBox: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    borderRadius: 12,
    padding: 10,
    backgroundColor: "rgba(255,122,0,0.1)",
  },
  ussd: { color: "#fff", fontSize: 12, flex: 1 },
  cta: {
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  ctaText: { color: "#fff", fontWeight: "900", fontSize: 16 },
  secondary: { alignItems: "center", paddingVertical: 6 },
  footnote: { color: colors.muted, fontSize: 11, textAlign: "center" },
  primary: {
    backgroundColor: ORANGE,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800" },
  link: { color: colors.emerald, fontWeight: "700" },
  txnList: {
    borderRadius: 18,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
  },
  txn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  txnIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  txnTitle: { color: "#fff", fontWeight: "700" },
  txnMeta: { color: colors.muted, fontSize: 11, marginTop: 2 },
  txnAmount: { fontWeight: "900" },
});
