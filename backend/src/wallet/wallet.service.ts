import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, WalletTxType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

interface LedgerOpts {
  orderId?: string;
  reference?: string;
}

/**
 * Portefeuille ARSODE. Toute opération s'exécute DANS une transaction fournie
 * par l'appelant (atomicité avec les commandes/escrow). Le solde est mis à jour
 * par UPDATE conditionnel (anti-course) et chaque mouvement est journalisé avec
 * le solde résultant (`balance_after`) — le grand livre est la source de vérité.
 */
@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getBalance(userId: string): Promise<bigint> {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    return wallet?.balance ?? 0n;
  }

  /** Crédite le portefeuille (vente libérée, remboursement, parrainage…). */
  async credit(
    tx: Tx,
    userId: string,
    amount: bigint,
    type: WalletTxType,
    opts: LedgerOpts = {},
  ): Promise<void> {
    if (amount <= 0n) throw new BadRequestException('Montant invalide.');
    const rows = await tx.$queryRaw<{ id: string; balance: bigint }[]>(Prisma.sql`
      UPDATE wallets SET balance = balance + ${amount}, updated_at = now()
      WHERE user_id = ${userId}::uuid
      RETURNING id, balance
    `);
    if (!rows.length) throw new BadRequestException('Portefeuille introuvable.');
    await this.writeLedger(tx, rows[0].id, type, 'credit', amount, rows[0].balance, opts);
  }

  /** Débite le portefeuille (paiement par wallet, retrait). Échoue si solde insuffisant. */
  async debit(
    tx: Tx,
    userId: string,
    amount: bigint,
    type: WalletTxType,
    opts: LedgerOpts = {},
  ): Promise<void> {
    if (amount <= 0n) throw new BadRequestException('Montant invalide.');
    const rows = await tx.$queryRaw<{ id: string; balance: bigint }[]>(Prisma.sql`
      UPDATE wallets SET balance = balance - ${amount}, updated_at = now()
      WHERE user_id = ${userId}::uuid AND balance >= ${amount}
      RETURNING id, balance
    `);
    if (!rows.length) throw new BadRequestException('Solde insuffisant.');
    await this.writeLedger(tx, rows[0].id, type, 'debit', amount, rows[0].balance, opts);
  }

  private writeLedger(
    tx: Tx,
    walletId: string,
    type: WalletTxType,
    direction: 'credit' | 'debit',
    amount: bigint,
    balanceAfter: bigint,
    opts: LedgerOpts,
  ): Promise<unknown> {
    return tx.walletTransaction.create({
      data: {
        walletId,
        type,
        direction,
        amount,
        balanceAfter,
        orderId: opts.orderId ?? null,
        reference: opts.reference ?? null,
      },
    });
  }
}
