export const round = (n: number, decimals = 0) => {
  return Math.round(n * Math.pow(10, decimals)) / Math.pow(10, decimals);
};
