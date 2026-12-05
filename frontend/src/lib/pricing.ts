export interface PriceBreakdown {
  baseMinor: number;
  convenienceFeeMinor: number;
  totalMinor: number;
  feePercentLabel: string;
}

const FINANCIAL_FEE_BPS = 500;
const CONVENIENCE_FEE_BPS = 1000;

/**
 * Splits a table's gross price (`priceMinor`) into base value + convenience fee,
 * matching the exact `convenienceFeeMinor` rounding in `src/payments/settlement.ts`.
 */
export function computeTablePriceBreakdown(totalMinor: number): PriceBreakdown {
  const safeTotal = Math.max(0, Math.round(totalMinor));
  const gross = BigInt(safeTotal);
  const fee = (bps: number) => Number((gross * BigInt(bps) + 5_000n) / 10_000n);
  const serviceFeeMinor = fee(FINANCIAL_FEE_BPS + CONVENIENCE_FEE_BPS);
  const financialFeeMinor = fee(FINANCIAL_FEE_BPS);
  const convenienceFeeMinor = Math.max(0, serviceFeeMinor - financialFeeMinor);
  const baseMinor = Math.max(0, safeTotal - convenienceFeeMinor);

  return {
    baseMinor,
    convenienceFeeMinor,
    totalMinor: safeTotal,
    feePercentLabel: '10%',
  };
}

export function sumPriceBreakdowns(totalsMinor: number[]): PriceBreakdown {
  let baseMinor = 0;
  let convenienceFeeMinor = 0;
  let totalMinor = 0;

  for (const itemMinor of totalsMinor) {
    const part = computeTablePriceBreakdown(itemMinor);
    baseMinor += part.baseMinor;
    convenienceFeeMinor += part.convenienceFeeMinor;
    totalMinor += part.totalMinor;
  }

  return {
    baseMinor,
    convenienceFeeMinor,
    totalMinor,
    feePercentLabel: '10%',
  };
}
