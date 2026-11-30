import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AdminDataController } from "./admin-data.controller";
import { AdminDataService } from "./admin-data.service";
import { AdminUsersController } from "./admin-users.controller";

@Module({
  imports: [AuthModule],
  controllers: [AdminUsersController, AdminDataController],
  providers: [AdminDataService],
})
export class AdminModule {}
