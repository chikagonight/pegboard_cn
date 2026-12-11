export const ratesPrefix = 'rates:';
export const ratesMinimum = 2;
export const ratesTitle = 'Курсы валют';
export const isRates = item => item.id.startsWith(ratesPrefix);
export const fiatCodes = ['RUB', 'USD', 'EUR', 'CNY', 'GBP', 'JPY', 'CHF', 'KZT', 'AED', 'TRY'];
export const cryptoCodes = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'TON', 'USDT', 'USDC'];
export const defaultPairs = ['USD/RUB', 'EUR/RUB', 'BTC/USD'];
export const maxPairs = 12;

export function createRates(pairs) {
  const valid = pair => {
    if (typeof pair !== 'string') return false;
    const [base, quote, extra] = pair.split('/');
    return extra === undefined && base !== quote &&
      [base, quote].every(code => fiatCodes.includes(code) || cryptoCodes.includes(code));
  };
  if (!Array.isArray(pairs) || !pairs.length || pairs.length > maxPairs ||
      new Set(pairs).size !== pairs.length || !pairs.every(valid)) {
    throw new RangeError(`Выберите от 1 до ${maxPairs} разных валютных пар. Валюты в каждой паре должны различаться.`);
  }
  return { pairs: [...pairs] };
}
