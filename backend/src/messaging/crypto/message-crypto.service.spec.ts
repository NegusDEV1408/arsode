import { MessageCryptoService } from './message-crypto.service';

const config = { getOrThrow: () => 'unit-test-secret-passphrase' } as never;

describe('MessageCryptoService', () => {
  const svc = new MessageCryptoService(config);

  it('chiffre puis déchiffre fidèlement (aller-retour)', () => {
    const plain = 'Bonjour, est-ce encore disponible ? 🙂';
    const enc = svc.encrypt(plain);
    expect(enc).not.toContain(plain);
    expect(enc.startsWith('v1:')).toBe(true);
    expect(svc.decrypt(enc)).toBe(plain);
  });

  it('produit un chiffré différent à chaque appel (IV aléatoire)', () => {
    const a = svc.encrypt('même message');
    const b = svc.encrypt('même message');
    expect(a).not.toBe(b);
    expect(svc.decrypt(a)).toBe(svc.decrypt(b));
  });

  it('renvoie tel quel un contenu non chiffré (rétrocompat) et null pour null', () => {
    expect(svc.decrypt('texte brut')).toBe('texte brut');
    expect(svc.decrypt(null)).toBeNull();
  });

  it('échoue si le chiffré a été altéré (intégrité GCM)', () => {
    const enc = svc.encrypt('intègre');
    const tampered = enc.slice(0, -4) + 'AAAA';
    expect(() => svc.decrypt(tampered)).toThrow();
  });
});
