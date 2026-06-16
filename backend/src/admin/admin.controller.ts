import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthUser } from '../auth/types/auth.types';
import { AdminService } from './admin.service';
import {
  RejectListingDto,
  ResolveDisputeDto,
  ResolveReportDto,
  SetUserStatusDto,
  UsersQueryDto,
} from './dto/admin.dto';

@Controller('admin')
@UseGuards(RolesGuard) // le JwtAuthGuard est global ; ici on vérifie le rôle back-office
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('stats')
  @Roles('admin', 'moderator', 'support')
  stats() {
    return this.admin.stats();
  }

  // ---- Modération ----
  @Get('listings/pending')
  @Roles('admin', 'moderator')
  moderationQueue() {
    return this.admin.moderationQueue();
  }

  @Post('listings/:id/approve')
  @Roles('admin', 'moderator')
  @HttpCode(HttpStatus.OK)
  approve(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.admin.approveListing(user, id);
  }

  @Post('listings/:id/reject')
  @Roles('admin', 'moderator')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: RejectListingDto,
  ) {
    return this.admin.rejectListing(user, id, dto.reason);
  }

  // ---- Signalements ----
  @Get('reports')
  @Roles('admin', 'moderator')
  reports() {
    return this.admin.reports();
  }

  @Post('reports/:id/resolve')
  @Roles('admin', 'moderator')
  @HttpCode(HttpStatus.OK)
  resolveReport(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ResolveReportDto,
  ) {
    return this.admin.resolveReport(user, id, dto.action, dto.note);
  }

  // ---- Utilisateurs ----
  @Get('users')
  @Roles('admin', 'moderator', 'support')
  users(@Query() query: UsersQueryDto) {
    return this.admin.users(query);
  }

  @Post('users/:id/status')
  @Roles('admin', 'moderator')
  @HttpCode(HttpStatus.OK)
  setUserStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: SetUserStatusDto,
  ) {
    return this.admin.setUserStatus(user, id, dto.status, dto.reason);
  }

  // ---- Litiges ----
  @Get('disputes')
  @Roles('admin', 'moderator')
  disputes() {
    return this.admin.disputes();
  }

  @Post('disputes/:id/resolve')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  resolveDispute(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: ResolveDisputeDto,
  ) {
    return this.admin.resolveDispute(user, id, dto.resolution, dto.note);
  }
}
