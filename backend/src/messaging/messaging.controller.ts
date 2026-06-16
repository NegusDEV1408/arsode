import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/types/auth.types';
import { ConversationsService } from './conversations.service';
import {
  CreateConversationDto,
  ListMessagesDto,
  MakeOfferDto,
  ReportConversationDto,
  RespondOfferDto,
  SendMessageDto,
} from './dto/messaging.dto';
import { MessagesService } from './messages.service';
import { OffersService } from './offers.service';

@Controller('conversations')
export class ConversationsController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly offers: OffersService,
  ) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateConversationDto) {
    return this.conversations.createOrGet(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.conversations.list(user);
  }

  @Get(':id/messages')
  messagesList(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Query() query: ListMessagesDto,
  ) {
    return this.messages.list(id, user, query);
  }

  @Post(':id/messages')
  send(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SendMessageDto,
  ) {
    return this.messages.send(id, user, dto);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  read(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.messages.markRead(id, user);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.OK)
  report(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ReportConversationDto,
  ) {
    return this.conversations.report(id, user, dto.reason, dto.details);
  }

  @Post(':id/offers')
  makeOffer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: MakeOfferDto,
  ) {
    return this.offers.make(id, user, dto.amount);
  }
}

@Controller('offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Post(':id/respond')
  respond(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RespondOfferDto,
  ) {
    return this.offers.respond(id, user, dto.action, dto.counterAmount);
  }
}

@Controller('blocks')
export class BlocksController {
  constructor(private readonly conversations: ConversationsService) {}

  @Post(':userId')
  @HttpCode(HttpStatus.OK)
  block(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: AuthUser) {
    return this.conversations.block(user.userId, userId);
  }

  @Delete(':userId')
  unblock(@Param('userId', ParseUUIDPipe) userId: string, @CurrentUser() user: AuthUser) {
    return this.conversations.unblock(user.userId, userId);
  }
}
