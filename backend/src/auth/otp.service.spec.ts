import { createHash } from 'crypto';
import { OtpService } from './otp.service';

const config = {
  get: (k: string, d?: string) =>
    k === 'OTP_TTL_MINUTES' ? '10' : k === 'OTP_MAX_ATTEMPTS' ? '5' : d,
} as never;

const sha = (c: string) => createHash('sha256').update(c).digest('hex');

function mockPrisma() {
  return {
    otpCode: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockResolvedValue({ id: 'otp-1' }),
      findFirst: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
    },
  };
}

describe('OtpService', () => {
  it('émet un code : invalide les précédents, stocke un hachage, envoie le SMS', async () => {
    const prisma = mockPrisma();
    const sms = { sendOtp: jest.fn().mockResolvedValue(undefined) };
    const svc = new OtpService(prisma as never, sms as never, config);

    await svc.issue('+221770000000', 'phone_verification');

    expect(prisma.otpCode.updateMany).toHaveBeenCalled(); // invalidation des anciens
    const created = prisma.otpCode.create.mock.calls[0][0].data;
    expect(created.codeHash).toMatch(/^[a-f0-9]{64}$/); // pas le code en clair
    expect(sms.sendOtp).toHaveBeenCalledWith('+221770000000', expect.stringMatching(/^\d{6}$/));
  });

  it('vérifie un code correct et le consomme', async () => {
    const prisma = mockPrisma();
    prisma.otpCode.findFirst.mockResolvedValue({
      id: 'otp-1',
      codeHash: sha('123456'),
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const svc = new OtpService(prisma as never, { sendOtp: jest.fn() } as never, config);

    await expect(svc.verify('+221770000000', '123456', 'phone_verification')).resolves.toBeUndefined();
    expect(prisma.otpCode.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ consumedAt: expect.any(Date) }) }),
    );
  });

  it('refuse un code incorrect et incrémente les tentatives', async () => {
    const prisma = mockPrisma();
    prisma.otpCode.findFirst.mockResolvedValue({
      id: 'otp-1',
      codeHash: sha('123456'),
      attempts: 0,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const svc = new OtpService(prisma as never, { sendOtp: jest.fn() } as never, config);

    await expect(svc.verify('+221770000000', '000000', 'phone_verification')).rejects.toThrow();
    expect(prisma.otpCode.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { attempts: { increment: 1 } } }),
    );
  });

  it('refuse un code expiré', async () => {
    const prisma = mockPrisma();
    prisma.otpCode.findFirst.mockResolvedValue({
      id: 'otp-1',
      codeHash: sha('123456'),
      attempts: 0,
      expiresAt: new Date(Date.now() - 1),
    });
    const svc = new OtpService(prisma as never, { sendOtp: jest.fn() } as never, config);
    await expect(svc.verify('+221770000000', '123456', 'phone_verification')).rejects.toThrow();
  });

  it('refuse après trop de tentatives', async () => {
    const prisma = mockPrisma();
    prisma.otpCode.findFirst.mockResolvedValue({
      id: 'otp-1',
      codeHash: sha('123456'),
      attempts: 5,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const svc = new OtpService(prisma as never, { sendOtp: jest.fn() } as never, config);
    await expect(svc.verify('+221770000000', '123456', 'phone_verification')).rejects.toThrow();
  });
});
