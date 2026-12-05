import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CollectionController } from "./collection.controller";
import { CollectionService } from "./collection.service";
import { ColumnAccessService } from "./column-access.service";
import { TableCatalogController } from "./table-catalog.controller";
import { TableCatalogService } from "./table-catalog.service";
import { DatabaseAssignmentsController } from "./database-assignments.controller";
import { DatabaseAssignmentsService } from "./database-assignments.service";

@Module({
  imports: [AuthModule],
  controllers: [CollectionController, TableCatalogController, DatabaseAssignmentsController],
  providers: [CollectionService, ColumnAccessService, TableCatalogService, DatabaseAssignmentsService],
})
export class CollectionModule {}
