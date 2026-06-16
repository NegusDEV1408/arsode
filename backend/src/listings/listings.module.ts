import { Module } from '@nestjs/common';
import { CategoriesController, ListingsController } from './listings.controller';
import { CategoriesService } from './categories.service';
import { ListingsSearchService } from './listings-search.service';
import { ListingsService } from './listings.service';

@Module({
  controllers: [ListingsController, CategoriesController],
  providers: [ListingsService, ListingsSearchService, CategoriesService],
  exports: [ListingsService],
})
export class ListingsModule {}
