import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { WorkflowsModule } from "./workflows/workflows.module";
import { AdminModule } from "./admin/admin.module";
import { SqlRequestsModule } from "./sql-requests/sql-requests.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({ global: true, secret: process.env.JWT_SECRET }),
    DbModule, AuthModule, WorkflowsModule, AdminModule, SqlRequestsModule,
  ],
})
export class AppModule {}
