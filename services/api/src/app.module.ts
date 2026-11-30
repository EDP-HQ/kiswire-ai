import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { WorkflowsModule } from "./workflows/workflows.module";
import { AdminModule } from "./admin/admin.module";
import { SqlRequestsModule } from "./sql-requests/sql-requests.module";
import { AppController } from "./app.controller";
import { resolve } from "node:path";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: [
        resolve(__dirname, "../.env"),
        resolve(__dirname, "../../../.env"),
      ],
    }),

    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_SECRET"),
        verifyOptions: { algorithms: ["HS256"] },
      }),
    }),

    DbModule,
    AuthModule,
    WorkflowsModule,
    AdminModule,
    SqlRequestsModule,
  ],

  controllers: [AppController],
})
export class AppModule {}
