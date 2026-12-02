import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { CollectionController } from "./collection.controller";
import { CollectionService } from "./collection.service";
import { ColumnAccessService } from "./column-access.service";

@Module({
  imports: [AuthModule],
  controllers: [CollectionController],
  providers: [CollectionService, ColumnAccessService],
})
export class CollectionModule {}
