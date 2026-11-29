import { Global, Module } from "@nestjs/common";
import { DbService } from "./db.service";
@Global()
@Module({ providers: [DbService], exports: [DbService] })
export class DbModule {}
// db.service.ts -> see docs/reference/auth-nestjs.ts (ksb + jarvis pools).
// Add: getFactoryPool(factoryCode) reading factories.db_server/db_name/secret_ref from JARVIS_DB.
