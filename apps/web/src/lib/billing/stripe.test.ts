import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPricesList = vi.fn();

vi.mock('stripe', () => ({
  default: class {
    prices = { list: (...args: unknown[]) => mockPricesList(...args) };
  },
}));

/**
 * The resolver keeps its answers in module state, so every test imports a
 * fresh copy of the module to start from an empty cache.
 */
async function loadResolver() {
  vi.resetModules();
  const { resolvePriceIdByLookupKey } = await import('./stripe');
  return resolvePriceIdByLookupKey;
}

describe('resolvePriceIdByLookupKey', () => {
  beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_dummy');
    mockPricesList.mockReset();
  });

  it('asks Stripe for the single active Price carrying the lookup key', async () => {
    mockPricesList.mockResolvedValue({ data: [{ id: 'price_monthly_5' }] });
    const resolve = await loadResolver();

    await expect(resolve('support_monthly_usd_5')).resolves.toBe('price_monthly_5');
    expect(mockPricesList).toHaveBeenCalledWith({
      lookup_keys: ['support_monthly_usd_5'],
      active: true,
      limit: 1,
    });
  });

  it('answers a repeated lookup from memory without calling Stripe again', async () => {
    mockPricesList.mockResolvedValue({ data: [{ id: 'price_monthly_5' }] });
    const resolve = await loadResolver();

    await resolve('support_monthly_usd_5');
    await expect(resolve('support_monthly_usd_5')).resolves.toBe('price_monthly_5');

    expect(mockPricesList).toHaveBeenCalledTimes(1);
  });

  it('keeps separate answers for separate lookup keys', async () => {
    mockPricesList
      .mockResolvedValueOnce({ data: [{ id: 'price_monthly_1' }] })
      .mockResolvedValueOnce({ data: [{ id: 'price_one_time' }] });
    const resolve = await loadResolver();

    await expect(resolve('support_monthly_usd_1')).resolves.toBe('price_monthly_1');
    await expect(resolve('support_one_time_usd')).resolves.toBe('price_one_time');
  });

  it('throws an error naming the lookup key when no active Price carries it', async () => {
    mockPricesList.mockResolvedValue({ data: [] });
    const resolve = await loadResolver();

    await expect(resolve('support_monthly_usd_50')).rejects.toThrow('support_monthly_usd_50');
  });

  it('does not remember a miss, so a key attached in Stripe afterwards resolves on the next call', async () => {
    mockPricesList
      .mockResolvedValueOnce({ data: [] })
      .mockResolvedValueOnce({ data: [{ id: 'price_monthly_50' }] });
    const resolve = await loadResolver();

    await expect(resolve('support_monthly_usd_50')).rejects.toThrow();
    await expect(resolve('support_monthly_usd_50')).resolves.toBe('price_monthly_50');
    expect(mockPricesList).toHaveBeenCalledTimes(2);
  });

  it('does not remember a Stripe API failure either', async () => {
    mockPricesList
      .mockRejectedValueOnce(new Error('Stripe is down'))
      .mockResolvedValueOnce({ data: [{ id: 'price_one_time' }] });
    const resolve = await loadResolver();

    await expect(resolve('support_one_time_usd')).rejects.toThrow('Stripe is down');
    await expect(resolve('support_one_time_usd')).resolves.toBe('price_one_time');
  });
});
