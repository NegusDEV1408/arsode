import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

/** Hachage des mots de passe avec bcrypt (14 rounds, conformément au cahier des charges). */
@Injectable()
export class PasswordService {
  private readonly rounds = 14;

  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  compare(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
