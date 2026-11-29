import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import * as sql from "mssql";

interface FactoryDatabase {
  db_server: string | null;
  db_name: string | null;
  secret_ref: string | null;
  is_active: boolean;
}

@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private jarvisPool: sql.ConnectionPool | undefined;
  private readonly factoryPools = new Map<string, Promise<sql.ConnectionPool>>();

  get jarvis(): sql.ConnectionPool {
    if (!this.jarvisPool) {
      throw new Error("JARVIS_DB connection is not initialized");
    }

    return this.jarvisPool;
  }

  async onModuleInit(): Promise<void> {
    this.jarvisPool = await new sql.ConnectionPool({
      server: this.requiredEnv("JARVIS_SERVER"),
      database: "JARVIS_DB",
      user: this.requiredEnv("JARVIS_USER"),
      password: this.requiredEnv("JARVIS_PASS"),
      options: { encrypt: false, trustServerCertificate: true },
    }).connect();
  }

  async onModuleDestroy(): Promise<void> {
    const factoryResults = await Promise.allSettled(this.factoryPools.values());
    const pools = [
      ...(this.jarvisPool ? [this.jarvisPool] : []),
      ...factoryResults.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      ),
    ];

    await Promise.all(pools.map((pool) => pool.close()));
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
    const result = await this.jarvis
      .request()
      .input("code", sql.NVarChar(10), code)
      .query<FactoryDatabase>(
        `SELECT db_server, db_name, secret_ref, is_active
         FROM factories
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

  private requiredEnv(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) {
      throw new Error(`Required environment variable ${name} is not set`);
    }

    return value;
  }
}
