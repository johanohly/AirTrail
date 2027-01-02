export const recapSeason = (now: Date) => {
  const month = now.getMonth();
  if (month === 11 && now.getDate() >= 15)
    return { year: now.getFullYear(), over: false };
  if (month === 0) return { year: now.getFullYear() - 1, over: true };
  return null;
};
