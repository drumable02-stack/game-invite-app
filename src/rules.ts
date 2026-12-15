export function deadline(
  game: { category: string; expiresAt?: string },
  now: number,
) {
  if (game.category !== "event") return "";
  const end = Date.parse(game.expiresAt!);
  if (now > end) return "만료";
  const day = (t: number) => Math.floor((t + 9 * 3600000) / 86400000);
  return "D-" + (day(end) - day(now));
}
export async function afterReward(
  watch: () => Promise<boolean | null>,
  action: () => Promise<void>,
) {
  const result = await watch().catch(() => null);
  if (result === true) await action();
  return result;
}
