import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { DbModule } from "./db/db.module";
import { AuthModule } from "./auth/auth.module";
import { WorkflowsModule } from "./workflows/workflows.module";
import { AdminModule } from "./admin/admin.module";
import { SqlRequestsModule } from "./sql-requests/sql-requests.module";
import { ZammadModule } from "./zammad/zammad.module";
import { MailModule } from "./mail/mail.module";
import { AppController } from "./app.controller";
import { HubChatController } from "./hub-chat.controller";
import { CollectionModule } from "./collection/collection.module";
import { resolve } from "node:path";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: [
        resolve(__dirname, "../.env"),
        resolve(__dirname, "../../../.env"),
        resolve(__dirname, "../../../.env.local"),
      ],
    }),

    DbModule,
    AuthModule,
    WorkflowsModule,
    AdminModule,
    SqlRequestsModule,
    ZammadModule,
    MailModule,
    CollectionModule,
  ],

  controllers: [AppController, HubChatController],
})
export class AppModule {}
