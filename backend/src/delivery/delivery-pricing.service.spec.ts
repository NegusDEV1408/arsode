import { DeliveryPricingService } from './delivery-pricing.service';

describe('DeliveryPricingService', () => {
  it('applique le tarif par défaut sans zone (multiple de 5)', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([]) };
    const svc = new DeliveryPricingService(prisma as never);

    const q = await svc.quote({ lat: 14.6928, lng: -17.4467 }, { lat: 14.704, lng: -17.476 });
    expect(q.distanceKm).toBeGreaterThan(0);
    expect(q.fee % 5).toBe(0);
    expect(q.fee).toBeGreaterThanOrEqual(500); // base par défaut
    expect(q.etaMinutes).toBeGreaterThan(15); // > prise en charge
  });

  it('distance nulle → uniquement la base', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([]) };
    const svc = new DeliveryPricingService(prisma as never);
    const q = await svc.quote({ lat: 14.7, lng: -17.47 }, { lat: 14.7, lng: -17.47 });
    expect(q.distanceKm).toBe(0);
    expect(q.fee).toBe(500);
  });

  it('majore le tarif en express', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([]) };
    const svc = new DeliveryPricingService(prisma as never);
    const normal = await svc.quote({ lat: 14.69, lng: -17.45 }, { lat: 14.73, lng: -17.48 }, false);
    const express = await svc.quote({ lat: 14.69, lng: -17.45 }, { lat: 14.73, lng: -17.48 }, true);
    expect(express.fee).toBeGreaterThan(normal.fee);
  });

  it('utilise le tarif de la zone quand le point est couvert', async () => {
    const prisma = {
      $queryRaw: jest
        .fn()
        .mockResolvedValue([{ base_fee: 1000n, per_km_fee: 300n, name: 'Plateau' }]),
    };
    const svc = new DeliveryPricingService(prisma as never);
    const q = await svc.quote({ lat: 14.69, lng: -17.45 }, { lat: 14.70, lng: -17.46 });
    expect(q.zone).toBe('Plateau');
    expect(q.fee).toBeGreaterThanOrEqual(1000);
  });

  it('feeForRoute renvoie le forfait par défaut si une coordonnée manque', async () => {
    const prisma = { $queryRaw: jest.fn() };
    const svc = new DeliveryPricingService(prisma as never);
    const fee = await svc.feeForRoute(null, { lat: 14.7, lng: -17.47 });
    expect(typeof fee).toBe('bigint');
    expect(fee).toBe(500n);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
