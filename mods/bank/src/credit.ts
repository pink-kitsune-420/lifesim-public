import type { Game, Json } from '@lifesim/engine';
interface CreditEntry {
  at: number;
  label: string;
  paid: boolean;
  amount: number;
}
export const creditHistory = (game: Game) => (game.world.flags.creditHistory ?? []) as unknown as CreditEntry[];
export function recordPayment(game: Game, label: string, amount: number, paid: boolean) {
  const history = creditHistory(game);
  game.setFlag(undefined, 'creditHistory', [...history.slice(-23), { at: game.world.time, label, amount, paid }] as unknown as Json);
}
export function creditOffer(game: Game) {
  const score = creditHistory(game)
    .slice(-8)
    .reduce((n, p) => n + (p.paid ? 1 : -2), 0);
  const [limit, principal, rate] = score >= 3 ? ([300, 450, 0.08] as const) : score < 0 ? ([100, 150, 0.16] as const) : ([200, 300, 0.1] as const);
  const weeks = 6;
  return { limit, principal, rate, weeks, payment: Math.round((principal * (1 + rate) * 100) / weeks) / 100 };
}

/** Business expansion loan offer scaled directly off `creditOffer(game)` and credit history. */
export function businessLoanOffer(game: Game) {
  const base = creditOffer(game);
  const principal = Math.round(base.principal * 4);
  const rate = Math.max(0.06, Math.round((base.rate - 0.01) * 100) / 100);
  const weeks = base.rate <= 0.08 ? 12 : base.rate <= 0.1 ? 10 : 8;
  const payment = Math.round((principal * (1 + rate) * 100) / weeks) / 100;
  const dailyShare = Math.round((payment / 7) * 100) / 100;
  return { principal, rate, weeks, payment, dailyShare };
}
