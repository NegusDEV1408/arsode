import { JwtService } from '@nestjs/jwt';
import { createHash } from 'crypto';
import { TokenService } from './token.service';

const SECRET = 'unit-access-secret';
const config = {
  getOrThrow: (k: string) => (k === 'JWT_ACCESS_SECRET' ? SECRET : ''),
  get: (_k: string, d?: string) => d,
} as never;

const baseUser = {
  id: 'user-1',
  accountType: 'buyer',
  staffRole: null,
  isCourier: false,
} as never;

function mockPrisma() {
  return {
    refreshToken: {
      create: jest.fn().mockResolvedValue({ id: 'rt-1' }),
      findUnique: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
}

describe('TokenService', () => {
  it('émet une paire access + refresh au bon format', async () => {
    const prisma = mockPrisma();
    const svc = new TokenService(new JwtService({}), prisma as never, config);
    const pair = await svc.issuePair(baseUser);

    expect(pair.refreshToken).toMatch(/^rt-1\.[a-f0-9]{64}$/);
    expect(pair.expiresIn).toBe('15m');
    const decoded = new JwtService({}).decode(pair.accessToken) as { sub: string; type: string };
    expect(decoded.sub).toBe('user-1');
    expect(decoded.type).toBe('access');
  });

  it('effectue la rotation : révoque l\'ancien refresh et en émet un nouveau', async () => {
    const prisma = mockPrisma();
    const secret = 'a'.repeat(64);
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      tokenHash: createHash('sha256').update(secret).digest('hex'),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 1_000_000),
      deviceInfo: null,
      user: { ...(baseUser as object), status: 'active' },
    });
    const svc = new TokenService(new JwtService({}), prisma as never, config);

    const pair = await svc.rotate(`rt-old.${secret}`);
    expect(prisma.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'rt-old' } }),
    );
    expect(pair.accessToken).toBeDefined();
  });

  it('rejette un refresh token malformé', async () => {
    const prisma = mockPrisma();
    const svc = new TokenService(new JwtService({}), prisma as never, config);
    await expect(svc.rotate('sans-point')).rejects.toThrow();
  });

  it('révoque toutes les sessions d\'un utilisateur', async () => {
    const prisma = mockPrisma();
    const svc = new TokenService(new JwtService({}), prisma as never, config);
    await svc.revokeAllForUser('user-1');
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1', revokedAt: null } }),
    );
  });
});
