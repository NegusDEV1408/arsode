import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ListingStatus } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AuthUser } from '../auth/types/auth.types';
import { CategoriesService } from './categories.service';
import {
  CreateListingDto,
  PublishListingDto,
  SearchListingsDto,
  UpdateListingDto,
} from './dto/listings.dto';
import { ListingsSearchService } from './listings-search.service';
import { ListingsService } from './listings.service';

@Controller('listings')
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly searchService: ListingsSearchService,
  ) {}

  // ---- Recherche (publique) ----
  @Public()
  @Get('search')
  search(@Query() dto: SearchListingsDto) {
    return this.searchService.search(dto);
  }

  // ---- Mes annonces (avant :id pour éviter la collision de route) ----
  @Get('mine')
  mine(@CurrentUser() user: AuthUser, @Query('status') status?: ListingStatus) {
    return this.listings.myListings(user, status);
  }

  // ---- Détail (public, incrémente les vues) ----
  @Public()
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.listings.findOne(id, { incrementView: true });
  }

  // ---- Création ----
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateListingDto) {
    return this.listings.create(user, dto);
  }

  // ---- Mise à jour ----
  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateListingDto,
  ) {
    return this.listings.update(id, user, dto);
  }

  // ---- Publication / dépublication ----
  @Post(':id/publish')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: PublishListingDto,
  ) {
    return this.listings.publish(id, user, dto.durationDays);
  }

  @Post(':id/unpublish')
  unpublish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.listings.unpublish(id, user);
  }

  // ---- Suppression (archivage) ----
  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.listings.remove(id, user);
  }
}

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  tree() {
    return this.categories.tree();
  }
}
