import { CheckoutService } from './checkout.service';

const buyer = { userId: 'buyer', accountType: 'buyer', staffRole: null, isCourier: false } as never;

describe('CheckoutService', () => {
  it('regroupe par vendeur, calcule sous-total, commission et net vendeur', async () => {
    const orderCreate = jest.fn().mockResolvedValue({});
    const tx = {
      orderGroup: {
        create: jest
          .fn()
          .mockResolvedValue({ id: 'og', subtotal: 13000n, deliveryFee: 0n, discount: 0n, total: 13000n }),
      },
      order: { create: orderCreate },
      subscription: { findFirst: jest.fn().mockResolvedValue(null) },
      subscriptionPlan: { findUnique: jest.fn().mockResolvedValue({ commissionRate: 0.05 }) },
    };
    const prisma = {
      listing: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'L1', sellerId: 'A', shopId: null, status: 'active', price: 5000n, stock: 5, variants: [] },
          { id: 'L2', sellerId: 'B', shopId: null, status: 'active', price: 3000n, stock: 5, variants: [] },
        ]),
      },
      $transaction: (cb: (t: typeof tx) => unknown) => cb(tx),
    };
    const payments = { initiate: jest.fn().mockResolvedValue({ paymentId: 'p', method: 'wallet', status: 'succeeded' }) };
    const pricing = { feeForRoute: jest.fn() };

    const svc = new CheckoutService(prisma as never, payments as never, pricing as never);

    const res = await svc.checkout(buyer, {
      items: [
        { listingId: 'L1', variantId: undefined, quantity: 2 },
        { listingId: 'L2', variantId: undefined, quantity: 1 },
      ],
      deliveryMethod: 'pickup_in_person',
      paymentMethod: 'wallet',
    } as never);

    // Deux vendeurs → deux commandes.
    expect(orderCreate).toHaveBeenCalledTimes(2);

    const orderA = orderCreate.mock.calls[0][0].data;
    expect(orderA.sellerId).toBe('A');
    expect(orderA.subtotal).toBe(10000n);
    expect(orderA.commission).toBe(500n); // 5 %
    expect(orderA.sellerPayout).toBe(9500n);

    const orderB = orderCreate.mock.calls[1][0].data;
    expect(orderB.subtotal).toBe(3000n);
    expect(orderB.commission).toBe(150n);
    expect(orderB.sellerPayout).toBe(2850n);

    // Total du groupe et initiation du paiement.
    expect(res.orderGroup.total).toBe('13000');
    expect(payments.initiate).toHaveBeenCalled();
  });

  it('rejette un article indisponible', async () => {
    const prisma = {
      listing: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'L1', sellerId: 'A', shopId: null, status: 'sold', price: 5000n, stock: 0, variants: [] },
        ]),
      },
    };
    const svc = new CheckoutService(prisma as never, {} as never, {} as never);
    await expect(
      svc.checkout(buyer, {
        items: [{ listingId: 'L1', quantity: 1 }],
        deliveryMethod: 'pickup_in_person',
        paymentMethod: 'wallet',
      } as never),
    ).rejects.toThrow();
  });
});
