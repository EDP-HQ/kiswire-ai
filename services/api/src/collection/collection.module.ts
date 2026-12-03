import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CollectionController } from "./collection.controller";
import { CollectionService } from "./collection.service";
import { ColumnAccessService } from "./column-access.service";
import { TableCatalogController } from "./table-catalog.controller";
import { TableCatalogService } from "./table-catalog.service";

@Module({
  imports: [AuthModule],
  controllers: [CollectionController, TableCatalogController],
  providers: [CollectionService, ColumnAccessService, TableCatalogService],
})
export class CollectionModule {}
