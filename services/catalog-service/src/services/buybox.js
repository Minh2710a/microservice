// Rank only offers for the SAME SKU and currency; amounts are integer minor units.
// Demonstration policy, not Amazon's proprietary algorithm.
export function rankOffers(offers, currency) {
  const eligible = offers.filter(o => o.active && o.stock > 0 && o.seller?.active && o.currency === currency);
  if (!eligible.length) return [];
  const min = Math.min(...eligible.map(o => o.priceMinor + o.shippingMinor));
  return eligible.map(o => {
    const totalMinor = o.priceMinor + o.shippingMinor;
    const priceScore = totalMinor === 0 ? 1 : min / totalMinor;
    const stockScore = Math.min(o.stock / 20, 1);
    const reputationScore = Math.max(0, Math.min(o.seller.reputation / 5, 1));
    return { ...o, totalMinor, score: 0.7 * priceScore + 0.1 * stockScore + 0.2 * reputationScore };
  }).sort((a,b) => b.score - a.score || a.totalMinor - b.totalMinor || a.sellerId.localeCompare(b.sellerId));
}
