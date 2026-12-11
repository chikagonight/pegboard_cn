import { cryptoCodes, fiatCodes } from './rates.mjs';

const refreshInterval = 5 * 60_000;
const positive = value => Number.isFinite(value) && value > 0;
const feeds = {
  fiat: {
    origin: 'https://www.cbr.ru/*',
    url: 'https://www.cbr.ru/scripts/XML_daily.asp',
    name: 'Банк России',
    async parse(response) {
      const xml = new DOMParser().parseFromString(new TextDecoder('windows-1251')
        .decode(await response.arrayBuffer()), 'application/xml');
      if (xml.documentElement.localName !== 'ValCurs') throw new Error('Invalid Bank of Russia response');
      const rates = { RUB: 1 };
      for (const currency of xml.querySelectorAll('Valute')) {
        const code = currency.querySelector('CharCode')?.textContent.trim();
        if (!fiatCodes.includes(code) || code === 'RUB') continue;
        const decimal = tag => Number(currency.querySelector(tag)?.textContent.trim().replace(',', '.'));
        const value = decimal('Value') / decimal('Nominal');
        if (positive(value)) rates[code] = value;
      }
      if (!rates.USD) throw new Error('Bank of Russia response is missing USD');
      return { rates, date: xml.documentElement.getAttribute('Date') };
    }
  },
  crypto: {
    origin: 'https://api.coinbase.com/*',
    url: 'https://api.coinbase.com/v2/exchange-rates?currency=USD',
    name: 'Coinbase',
    async parse(response) {
      const { data } = await response.json();
      if (data?.currency !== 'USD') throw new Error('Invalid Coinbase response');
      const rates = { USD: 1 };
      for (const code of cryptoCodes) {
        const value = 1 / Number(data.rates?.[code]);
        if (positive(value)) rates[code] = value;
      }
      if (Object.keys(rates).length === 1) throw new Error('Coinbase response is missing crypto rates');
      return { rates };
    }
  }
};

function sourcesFor(pair) {
  const codes = pair.split('/');
  const hasCrypto = codes.some(code => cryptoCodes.includes(code));
  if (!hasCrypto) return ['fiat'];
  return codes.some(code => code !== 'USD' && fiatCodes.includes(code)) ? ['fiat', 'crypto'] : ['crypto'];
}

export function calculateRate(pair, fiat, crypto) {
  const [base, quote] = pair.split('/');
  const sources = sourcesFor(pair);
  function unit(code) {
    if (sources.length === 1) return (sources[0] === 'fiat' ? fiat : crypto)?.[code];
    return cryptoCodes.includes(code) ? crypto?.[code] * fiat?.USD : fiat?.[code];
  }
  const value = unit(base) / unit(quote);
  return positive(value) ? value : undefined;
}

export function createRateFeed(permissions, render) {
  const readings = { fiat: {}, crypto: {} };
  const namesFor = pairs => [...new Set(pairs.flatMap(sourcesFor))];
  const format = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 7 });

  function describe(pair) {
    const names = sourcesFor(pair);
    const entries = names.map(name => readings[name]);
    const value = calculateRate(pair, readings.fiat.data?.rates, readings.crypto.data?.rates);
    const source = names.map(name => name === 'fiat' && readings.fiat.data?.date
      ? `${feeds.fiat.name}, ${readings.fiat.data.date}` : feeds[name].name).join(' + ');
    return {
      value: value === undefined ? '—' : format.format(value),
      pending: entries.some(entry => entry.loading || (entry.granted === undefined && !entry.failed)),
      needsAccess: entries.some(entry => entry.granted === false),
      failed: entries.some(entry => entry.failed) || (value === undefined && entries.every(entry => entry.data)),
      stale: value !== undefined && entries.some(entry => entry.failed),
      source,
    };
  }

  async function refresh(pairs) {
    if (!permissions || document.hidden) return;
    await Promise.all(namesFor(pairs).map(async name => {
      const entry = readings[name];
      if (entry.loading) return;
      const feed = feeds[name];
      entry.loading = true;
      try {
        entry.granted = await permissions.contains({ origins: [feed.origin] });
        if (!entry.granted) {
          entry.checkedAt = 0;
          entry.data = undefined;
          entry.failed = false;
          return;
        }
        if (document.hidden || Date.now() - (entry.checkedAt ?? 0) < refreshInterval) return;
        entry.checkedAt = Date.now();
        const response = await fetch(feed.url, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error('Rate provider unavailable');
        entry.data = await feed.parse(response);
        entry.failed = false;
      } catch {
        entry.failed = true;
      } finally {
        entry.loading = false;
        render();
      }
    }));
  }

  function access(pairs) {
    const origins = namesFor(pairs).filter(name => readings[name].granted !== true).map(name => feeds[name].origin);
    return permissions.request({ origins });
  }

  return { access, describe, refresh };
}
