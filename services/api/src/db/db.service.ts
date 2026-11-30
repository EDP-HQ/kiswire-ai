import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import * as sql from "mssql";

interface FactoryDatabase {
  db_server: string | null;
  db_name: string | null;
  secret_ref: string | null;
  is_active: boolean;
}

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly centralPools = new Map<string, Promise<sql.ConnectionPool>>();
  private readonly factoryPools = new Map<string, Promise<sql.ConnectionPool>>();

  get jarvis(): Promise<sql.ConnectionPool> {
    return this.getCentralPool("JARVIS", "JARVIS_DB");
  }

  get ksb(): Promise<sql.ConnectionPool> {
    return this.getCentralPool("KSB", "ksbcimdb");
  }

  private getCentralPool(prefix: string, database: string): Promise<sql.ConnectionPool> {
    const existing = this.centralPools.get(prefix);
    if (existing) return existing;

    const connection = this.connect(prefix, database).catch((error: unknown) => {
      this.centralPools.delete(prefix);
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Could not connect to ${database}: ${message}`);
      throw new ServiceUnavailableException(`${database} is unavailable`);
    });
    this.centralPools.set(prefix, connection);
    return connection;
  }

  private async connect(prefix: string, database: string): Promise<sql.ConnectionPool> {
    const port = process.env[`${prefix}_PORT`]?.trim();
    return new sql.ConnectionPool({
      server: this.requiredEnv(`${prefix}_SERVER`),
      database: process.env[`${prefix}_DATABASE`]?.trim() || database,
      user: this.requiredEnv(`${prefix}_USER`),
      password: this.requiredEnv(`${prefix}_PASS`, false),
      port: port ? Number(port) : undefined,
      options: { encrypt: false, trustServerCertificate: true },
    }).connect();
  }

  async onModuleDestroy(): Promise<void> {
    const results = await Promise.allSettled([...this.centralPools.values(), ...this.factoryPools.values()]);
    await Promise.all(results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value.close()] : [],
    ));
  }

  async transaction<T>(run: (transaction: sql.Transaction) => Promise<T>): Promise<T> {
    const transaction = (await this.jarvis).transaction();
    await transaction.begin();
    try {
      const result = await run(transaction);
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback().catch(() => undefined);
      throw error;
    }
  }

  async audit(transaction: sql.Transaction, userId: number, entity: string, id: number | string, action: string) {
    const entityId = String(id);
    await transaction.request().query`
      INSERT INTO dbo.audit_log (user_id, entity, entity_id, action)
      VALUES (${userId}, ${entity}, ${entityId}, ${action})
    `;
  }

  async getFactoryPool(factoryCode: string): Promise<sql.ConnectionPool> {
    const code = factoryCode.trim().toUpperCase();
    if (!code) {
      throw new Error("Factory code must not be empty");
    }

    const existingPool = this.factoryPools.get(code);
    if (existingPool) {
      return existingPool;
    }

    const poolPromise = this.createFactoryPool(code);
    this.factoryPools.set(code, poolPromise);
    try {
      return await poolPromise;
    } catch (error) {
      this.factoryPools.delete(code);
      throw error;
    }
  }

  private async createFactoryPool(code: string): Promise<sql.ConnectionPool> {
    const result = await (await this.jarvis)
      .request()
      .input("code", sql.NVarChar(10), code)
      .query<FactoryDatabase>(
        `SELECT db_server, db_name, secret_ref, is_active
         FROM dbo.factories
         WHERE code = @code`,
      );
    const factory = result.recordset[0];

    if (!factory || !factory.is_active) {
      throw new Error(`Factory "${code}" was not found or is inactive`);
    }
    if (!factory.db_server || !factory.db_name) {
      throw new Error(`Factory "${code}" is missing its database server or name`);
    }

    const passwordEnv = factory.secret_ref?.trim() || "FACTORY_PASS";
    const password = process.env[passwordEnv];
    if (!password) {
      throw new Error(`Factory "${code}" database password is not configured in ${passwordEnv}`);
    }

    return new sql.ConnectionPool({
      server: factory.db_server,
      database: factory.db_name,
      user: this.requiredEnv("FACTORY_USER"),
      password,
      options: { encrypt: false, trustServerCertificate: true },
    }).connect();
  }

  private requiredEnv(name: string, trim = true): string {
    const value = process.env[name];
    if (!value?.trim()) {
      throw new Error(`Required environment variable ${name} is not set`);
    }

    return trim ? value.trim() : value;
  }
}
