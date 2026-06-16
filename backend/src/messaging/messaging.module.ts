import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConversationsService } from './conversations.service';
import { MessageCryptoService } from './crypto/message-crypto.service';
import {
  BlocksController,
  ConversationsController,
  OffersController,
} from './messaging.controller';
import { MessagesService } from './messages.service';
import { MessagingGateway } from './messaging.gateway';
import { OffersService } from './offers.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [ConversationsController, OffersController, BlocksController],
  providers: [
    ConversationsService,
    MessagesService,
    OffersService,
    MessageCryptoService,
    MessagingGateway,
  ],
  exports: [ConversationsService],
})
export class MessagingModule {}
