import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const svc = new PasswordService();

  it('hache un mot de passe (jamais en clair) et le vérifie', async () => {
    const plain = 'MotDePasse123';
    const hash = await svc.hash(plain);
    expect(hash).not.toBe(plain);
    expect(hash).toMatch(/^\$2[aby]\$14\$/); // bcrypt, 14 rounds
    expect(await svc.compare(plain, hash)).toBe(true);
  });

  it('rejette un mauvais mot de passe', async () => {
    const hash = await svc.hash('bon');
    expect(await svc.compare('mauvais', hash)).toBe(false);
  });

  it('produit des hachages différents pour la même entrée (sel)', async () => {
    const a = await svc.hash('identique');
    const b = await svc.hash('identique');
    expect(a).not.toBe(b);
  });
});
