import { EscrowService } from '../src/orders/escrow.service';
import { PaymentsService } from '../src/orders/payments.service';
import { WalletService } from '../src/wallet/wallet.service';

/**
 * Parcours d'achat complet (couche service, Prisma simulé) :
 *   paiement par wallet → exécution → séquestre « held » → libération vers le vendeur.
 * Vérifie les invariants monétaires sans base de données.
 */
describe('Parcours d\'achat (paiement → séquestre → libération)', () => {
  function buildFakePrisma() {
    const heldEscrow = {
      status: 'held',
      amount: 9000n,
      order: { id: 'o1', sellerId: 'seller', sellerPayout: 8000n, orderNumber: 'ARS-1' },
    };
    const fake: Record<string, unknown> = {};
    Object.assign(fake, {
      payment: {
        create: jest.fn().mockResolvedValue({ id: 'pay1', orderGroupId: 'og1' }),
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn(),
      },
      orderGroup: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'og1',
          status: 'pending',
          orders: [
            {
              id: 'o1',
              sellerId: 'seller',
              buyerId: 'buyer',
              subtotal: 9000n,
              sellerPayout: 8000n,
              orderNumber: 'ARS-1',
              deliveryMethod: 'arsode_delivery',
              items: [{ listingId: 'l1', variantId: null, quantity: 1 }],
            },
          ],
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      order: { update: jest.fn().mockResolvedValue({}) },
      escrowHold: {
        findUnique: jest.fn().mockResolvedValueOnce(null).mockResolvedValue(heldEscrow),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
      listing: { update: jest.fn().mockResolvedValue({ stock: 0 }) },
      listingVariant: { update: jest.fn().mockResolvedValue({}) },
      sellerProfile: { update: jest.fn().mockResolvedValue({}) },
      notification: { create: jest.fn().mockResolvedValue({}) },
      walletTransaction: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'w', balance: 100000n }]),
      $transaction: (cb: (t: unknown) => unknown) => cb(fake),
    });
    return fake;
  }

  it('paye via le wallet, met les fonds sous séquestre, puis crédite le vendeur à la libération', async () => {
    const prisma = buildFakePrisma();
    const events = { emit: jest.fn() };
    const provider = { name: 'mock', initiate: jest.fn(), checkStatus: jest.fn() };

    const wallet = new WalletService(prisma as never);
    const escrow = new EscrowService(prisma as never, wallet);
    const payments = new PaymentsService(
      prisma as never,
      wallet,
      escrow,
      events as never,
      provider as never,
    );

    // 1) Paiement par portefeuille
    const result = await payments.initiate(
      { id: 'og1', buyerId: 'buyer', total: 10000n } as never,
      'wallet',
    );
    expect(result.status).toBe('succeeded');

    const wtx = (prisma.walletTransaction as { create: jest.Mock }).create;
    // Débit acheteur de 10 000 FCFA
    expect(wtx.mock.calls[0][0].data).toMatchObject({ direction: 'debit', amount: 10000n });

    // 2) Exécution : séquestre créé (held), commande payée, événement émis
    expect((prisma.escrowHold as { create: jest.Mock }).create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'held', amount: 9000n }) }),
    );
    expect((prisma.order as { update: jest.Mock }).update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'paid' } }),
    );
    expect(events.emit).toHaveBeenCalledWith('order.paid', expect.objectContaining({ orderId: 'o1' }));

    // 3) Libération du séquestre → crédit vendeur (net) + commande complétée
    await escrow.release('o1');

    expect(wtx.mock.calls.some((c) => {
      const d = c[0].data;
      return d.direction === 'credit' && d.amount === 8000n && d.type === 'sale';
    })).toBe(true);
    expect((prisma.escrowHold as { update: jest.Mock }).update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'released' }) }),
    );
    expect((prisma.order as { update: jest.Mock }).update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'completed' }) }),
    );
  });
});
