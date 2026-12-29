import type { AppCurrency } from "@/src/product-options";
import { walletEntryWord } from "@/src/status-words";

export const RAIL_PROVIDERS = ["MPESA", "ORANGE", "AIRTEL"] as const;
export type RailProvider = (typeof RAIL_PROVIDERS)[number];

export const WALLET_BUCKETS = ["BUYER", "VENDOR", "COURIER"] as const;
export type WalletBucket = (typeof WALLET_BUCKETS)[number];

export type WalletBalances = {
  balanceCents?: number;
  currency?: string | null;
  usdCents?: number;
  cdfCents?: number;
  kwCents?: number;
};

export type WalletPots = {
  BUYER: number;
  VENDOR: number;
  COURIER: number;
};

export type WalletTxn = {
  id: string;
  type: string;
  amountCents: number;
  currency?: string;
  status: string;
  provider: string;
  phone: string | null;
  reference: string | null;
  createdAt: string;
  metadata?: {
    /** Transport d'un colis vers une autre ville. */
    transport?: "PAID" | "REFUNDED" | "DELIVERY_PAID" | "DELIVERY_REFUNDED";
  } | null;
};

export type PayResult = {
  error?: string;
  transactionId?: string | null;
  movementId?: string;
  status?: string;
  ussdHint?: string | null;
  paymentUrl?: string | null;
  alreadyApplied?: boolean;
  alreadyConfirmed?: boolean;
  beneficiaryUserId?: string | null;
  balanceCents?: number;
  payerBalanceAfter?: number;
  currency?: string;
};

export function parseWalletCurrency(value?: string | null): AppCurrency {
  if (value === "CDF" || value === "KW" || value === "USD") return value;
  return "USD";
}

export function walletCents(
  wallet: WalletBalances | null | undefined,
  currency?: string | null,
) {
  const code = parseWalletCurrency(currency ?? wallet?.currency);
  if (!wallet) return 0;
  if (code === "CDF") return Math.max(0, wallet.cdfCents ?? 0);
  if (code === "KW") return Math.max(0, wallet.kwCents ?? 0);
  const usd = Math.max(0, wallet.usdCents ?? 0);
  const display = Math.max(0, wallet.balanceCents ?? 0);
  return usd > 0 ? usd : display;
}

export function emptyPots(): WalletPots {
  return { BUYER: 0, VENDOR: 0, COURIER: 0 };
}

export function providerLabel(id: string) {
  if (id === "MPESA") return "M-Pesa";
  if (id === "ORANGE") return "Orange";
  if (id === "AIRTEL") return "Airtel";
  if (id === "CARD") return "Visa / Mastercard";
  if (id === "INTERNAL") return "Solde Kwetu Shop";
  return id;
}

export function txnLabel({ type, reference, metadata }: Pick<WalletTxn, "type" | "reference" | "metadata">) {
  if (metadata?.transport === "PAID") {
    return type === "PURCHASE" ? "Transport payé" : "Transport reçu, à payer au transporteur";
  }
  if (metadata?.transport === "REFUNDED") {
    return type === "REFUND" ? "Transport remboursé" : "Transport rendu au client";
  }
  if (metadata?.transport === "DELIVERY_PAID") return "Livraison à domicile payée";
  if (metadata?.transport === "DELIVERY_REFUNDED") return "Livraison à domicile remboursée";
  if (metadata?.transport === "RUN_PAID") return "Course de l’article signalé";
  if (metadata?.transport === "RUN_REFUNDED") return "Course remboursée";
  if (type === "REFUND") return "Remboursement";
  if (type === "PURCHASE") return "Achat";
  if (type === "ADJUSTMENT") return "Ajustement";
  if (type === "TRANSFER_IN") return "Reçu";
  if (type === "TRANSFER_OUT") return "Envoyé";
  if (type === "DEPOSIT") return "Recharge";
  if (type === "WITHDRAWAL") return "Retrait";
  return walletEntryWord({ type, reference, metadata });
}

/**
 * Les 3 « poches » du portefeuille, en mots simples pour le client :
 * d'où vient l'argent.
 */
export function bucketLabel(bucket: WalletBucket) {
  if (bucket === "VENDOR") return "Ventes";
  if (bucket === "COURIER") return "Livraisons";
  return "Recharges";
}

/** Explication courte affichée sous chaque poche. */
export function bucketHint(bucket: WalletBucket) {
  if (bucket === "VENDOR") return "Gagné en vendant";
  if (bucket === "COURIER") return "Gagné en livrant";
  return "Ajouté pour acheter";
}

export function withdrawFeePct(
  bucket: WalletBucket,
  withdrawFeePctValue = 5,
) {
  return bucket === "VENDOR" ? 0 : withdrawFeePctValue;
}

export function depositFeeCents(grossCents: number, depositFeePct = 5) {
  return Math.floor(Math.max(0, grossCents) * depositFeePct / 100);
}
