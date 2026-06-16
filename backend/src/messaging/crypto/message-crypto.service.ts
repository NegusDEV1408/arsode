import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

/**
 * Chiffrement des messages AU REPOS (AES-256-GCM). La clé serveur dérive de
 * MESSAGE_ENCRYPTION_KEY (n'importe quelle passphrase → SHA-256 = 32 octets).
 *
 * NB : il s'agit d'un chiffrement au repos, pas d'un chiffrement de bout en bout.
 * Un vrai E2EE nécessiterait des clés détenues par les clients (le serveur ne
 * pourrait alors plus lire/indexer) — évolution possible, hors périmètre v1.
 */
@Injectable()
export class MessageCryptoService {
  private readonly key: Buffer;
  private static readonly PREFIX = 'v1';

  constructor(config: ConfigService) {
    const secret = config.getOrThrow<string>('MESSAGE_ENCRYPTION_KEY');
    this.key = createHash('sha256').update(secret).digest();
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [
      MessageCryptoService.PREFIX,
      iv.toString('base64'),
      tag.toString('base64'),
      ct.toString('base64'),
    ].join(':');
  }

  decrypt(stored: string | null): string | null {
    if (!stored) return null;
    const parts = stored.split(':');
    if (parts.length !== 4 || parts[0] !== MessageCryptoService.PREFIX) {
      return stored; // donnée non chiffrée (rétrocompat) — renvoyée telle quelle
    }
    const [, ivB64, tagB64, ctB64] = parts;
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const pt = Buffer.concat([
      decipher.update(Buffer.from(ctB64, 'base64')),
      decipher.final(),
    ]);
    return pt.toString('utf8');
  }
}
