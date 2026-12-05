import { ForbiddenException, HttpException, Injectable, Logger, NotFoundException, OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import * as sql from "mssql";

interface FactoryDatabase {
  db_server: string | null;
  db_name: string | null;
  secret_ref: string | null;
  is_active: boolean;
}

export type CollectionObject = { id: number; schemaName: string; name: string; kind: "table" | "view" };
export type CatalogObject = Omit<CollectionObject, "kind"> & {
  databaseName: string;
  createdAt: string;
  kind: CollectionObject["kind"] | "function" | "stored procedure";
};
type CatalogDatabase = { name: string; state: string; canConnect: number | null };
export type CollectionPreview = { object: CollectionObject; columns: string[]; rows: (string | null)[][] };
export type CollectionColumn = { id: number; name: string; readable: boolean };

const collectionGuard = `
  IF IS_SRVROLEMEMBER('sysadmin') = 1 OR IS_MEMBER('db_owner') = 1
    OR IS_MEMBER('db_datawriter') = 1 OR IS_MEMBER('db_ddladmin') = 1
    OR HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CONTROL') = 1
  BEGIN
    RAISERROR ('The collection login has elevated SQL permissions.', 16, 1);
    RETURN;
  END;
`;
const collectionObjectColumns = `o.object_id AS id, s.name AS schemaName, o.name,
  CASE WHEN o.type = 'U' THEN 'table' ELSE 'view' END AS kind`;
const collectionObjectFilter = "o.is_ms_shipped = 0 AND o.type IN ('U', 'V')";
const catalogObjectFilter = "o.is_ms_shipped = 0 AND o.type IN ('U', 'V', 'FN', 'IF', 'TF', 'FS', 'FT', 'AF', 'P', 'PC', 'XP')";
const catalogObjectColumns = `o.object_id AS id, s.name AS schemaName, o.name,
  CASE WHEN o.type = 'U' THEN 'table' WHEN o.type = 'V' THEN 'view'
       WHEN o.type IN ('P', 'PC', 'XP') THEN 'stored procedure' ELSE 'function' END AS kind,
  DB_NAME() AS databaseName, CONVERT(varchar(23), o.create_date, 121) AS createdAt`;
const sqlIdentifier = (name: string) => "[" + name.replace(/]/g, "]]") + "]";

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly centralPools = new Map<string, Promise<sql.ConnectionPool>>();
  private readonly factoryPools = new Map<string, Promise<sql.ConnectionPool>>();

  get jarvis(): Promise<sql.ConnectionPool> {
    return this.getCentralPool("JARVIS", process.env.JARVIS_DATABASE?.trim() || "JARVIS_DB");
  }

  get ksb(): Promise<sql.ConnectionPool> {
    return this.getCentralPool("KSB", process.env.LOGIN_DATABASE?.trim() || "ksbcimdb");
  }

  get ksbCollectionConfigured(): boolean {
    const user = process.env.DB1_COLLECTION_USER?.trim().toLowerCase();
    return Boolean(user && user !== "sa" && process.env.DB1_COLLECTION_PASS?.trim() &&
      user !== process.env.KSB_USER?.trim().toLowerCase());
  }

  async collectKsbMetadata(beforeQuery: () => Promise<void>): Promise<{ tables: number; views: number }> {
    return this.withCollectionPool(async pool => {
      await beforeQuery();
      const result = await pool.request().query<{ tables: number; views: number }>(`
        ${collectionGuard}
        SELECT COUNT(CASE WHEN type = 'U' THEN 1 END) AS tables,
               COUNT(CASE WHEN type = 'V' THEN 1 END) AS [views]
        FROM sys.objects
        WHERE is_ms_shipped = 0 AND type IN ('U', 'V');
      `);
      return result.recordset[0];
    });
  }

  async listKsbCollectionObjects(): Promise<(CollectionObject & Pick<CatalogObject, "databaseName" | "createdAt">)[]> {
    return this.withCollectionPool(async pool => {
      const result = await pool.request().query<CollectionObject & Pick<CatalogObject, "databaseName" | "createdAt">>(`
        ${collectionGuard}
        SELECT ${collectionObjectColumns}, DB_NAME() AS databaseName,
               CONVERT(varchar(23), o.create_date, 121) AS createdAt
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        WHERE ${collectionObjectFilter}
        ORDER BY s.name, o.name, o.object_id;
      `);
      return result.recordset;
    });
  }

  async discoverKsbCatalog() {
    const discoveryDatabase = process.env.DB1_DATABASE?.trim() || "master";
    const databases = await this.withCollectionPool(async pool => {
      const { recordset } = await pool.request().query<CatalogDatabase>(`
        ${collectionGuard}
        SELECT name, state_desc AS state, HAS_DBACCESS(name) AS canConnect
        FROM sys.databases WHERE database_id > 4 ORDER BY name;
      `);
      return recordset;
    }, discoveryDatabase);

    const results = await Promise.all(databases.map(async database => {
      if (database.canConnect !== 1) return { ...database, status: "unavailable" as const, objects: [] };
      try {
        const objects = await this.withCollectionPool(async pool => {
          const { recordset } = await pool.request().query<CatalogObject>(`
            ${collectionGuard}
            SELECT ${catalogObjectColumns}
            FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
            WHERE ${catalogObjectFilter}
            ORDER BY s.name, o.name, o.object_id;
          `);
          return recordset;
        }, database.name);
        return { ...database, status: "available" as const, objects };
      } catch {
        return { ...database, status: "query failed" as const, objects: [] };
      }
    }));
    return { databases: results.map(({ name, state, status, objects }) => ({ name, state, status, count: objects.length })),
      objects: results.flatMap(result => result.objects) };
  }

  async ksbCatalogMetadata(database: string, ids: number[]) {
    if (!ids.length || ids.length > 6 || ids.some(id => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
      throw new ForbiddenException("Invalid catalog object scope.");
    }
    return this.withCollectionPool(async pool => {
      const request = pool.request();
      const parameters = ids.map((id, i) => {
        request.input("id" + i, sql.Int, id);
        return "@id" + i;
      });
      const result = await request.query<CatalogObject & { fieldName: string | null; fieldKind: string | null }>(`
        ${collectionGuard}
        SELECT ${catalogObjectColumns}, metadata.fieldName, metadata.fieldKind
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        OUTER APPLY (
          SELECT TOP (24) fields.fieldName, fields.fieldKind, fields.position
          FROM (
            SELECT c.name AS fieldName, 'column' AS fieldKind, c.column_id AS position
            FROM sys.columns c WHERE c.object_id = o.object_id
            UNION ALL
            SELECT p.name, 'parameter', p.parameter_id
            FROM sys.parameters p WHERE p.object_id = o.object_id AND p.parameter_id > 0
          ) AS fields
          ORDER BY fields.fieldKind DESC, fields.position
        ) AS metadata
        WHERE ${catalogObjectFilter} AND o.object_id IN (${parameters.join(",")})
        ORDER BY o.object_id, metadata.fieldKind DESC, metadata.position;
      `);
      const items = new Map<number, CatalogObject & { columns: string[]; parameters: string[] }>();
      for (const { fieldName, fieldKind, ...object } of result.recordset) {
        const item = items.get(object.id) ?? { ...object, columns: [], parameters: [] };
        if (fieldName !== null) (fieldKind === "parameter" ? item.parameters : item.columns).push(fieldName);
        items.set(object.id, item);
      }
      return [...items.values()];
    }, database);
  }

  async collectKsbSample(objectId: number, beforeQuery: () => Promise<void>): Promise<CollectionPreview> {
    return this.withCollectionPool(async pool => {
      await beforeQuery();
      const { object, columns: available } = await this.readKsbSampleAccess(pool, objectId);
      const columns = available.filter(column => column.readable).slice(0, 12).map(column => column.name);
      if (!columns.length) throw new ForbiddenException("The DB1 login needs SELECT on supported columns to preview this object.");

      const name = `${sqlIdentifier(object.schemaName)}.${sqlIdentifier(object.name)}`;
      const projection = columns.map((column, index) =>
        `CONVERT(nvarchar(160), ${sqlIdentifier(column)}) AS [c${index}]`).join(", ");
      await beforeQuery();
      const sample = await pool.request().input("id", sql.Int, objectId).input("name", sql.NVarChar(517), name)
        .query<Record<string, string | null>>(`
          IF OBJECT_ID(@name) IS NULL OR OBJECT_ID(@name) <> @id
          BEGIN
            RAISERROR ('The selected DB1 object changed.', 16, 1);
            RETURN;
          END;
          SELECT TOP (5) ${projection} FROM ${name};
        `);
      return { object, columns, rows: sample.recordset.map(row => columns.map((_, index) => row[`c${index}`])) };
    });
  }

  async ksbSampleAccess(objectId: number) {
    return this.withCollectionPool(async pool => {
      const { object, columns } = await this.readKsbSampleAccess(pool, objectId);
      return { object, columns, columnCount: Math.min(12, columns.filter(column => column.readable).length) };
    });
  }

  private async readKsbSampleAccess(pool: sql.ConnectionPool, objectId: number) {
    const result = await pool.request().input("id", sql.Int, objectId).query<[CollectionObject, CollectionColumn]>(`
        ${collectionGuard}
        SELECT ${collectionObjectColumns}
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        WHERE o.object_id = @id AND ${collectionObjectFilter};

        SELECT c.column_id AS id, c.name,
          CAST(COALESCE(HAS_PERMS_BY_NAME(QUOTENAME(s.name) + N'.' + QUOTENAME(o.name),
            'OBJECT', 'SELECT',
            CASE WHEN CHARINDEX(N'[', c.name) > 0 OR CHARINDEX(N']', c.name) > 0
              THEN QUOTENAME(c.name) ELSE c.name END, 'COLUMN'), 0) AS bit) AS readable
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        JOIN sys.columns c ON c.object_id = o.object_id
        WHERE o.object_id = @id AND ${collectionObjectFilter}
          AND c.system_type_id IN (36, 40, 41, 42, 43, 48, 52, 56, 58, 59, 60, 61, 62,
                                   104, 106, 108, 122, 127, 167, 175, 231, 239)
          AND c.max_length <> -1
        ORDER BY c.column_id;
      `);
    const object = result.recordsets[0][0];
    if (!object) throw new NotFoundException("This DB1 table or view is no longer visible.");
    return { object, columns: result.recordsets[1] };
  }

  private collectionDatabase() {
    const database = process.env.DB1_DATABASE?.trim();
    return database && database.toLowerCase() !== "master" ? database : "ksbcimdb";
  }

  private async withCollectionPool<T>(read: (pool: sql.ConnectionPool) => Promise<T>, database = this.collectionDatabase()): Promise<T> {
    if (!this.ksbCollectionConfigured) {
      throw new ServiceUnavailableException("Configure a separate read-only KSB collection login.");
    }
    const port = process.env.KSB_PORT?.trim();
    const pool = new sql.ConnectionPool({
      server: this.requiredEnv("KSB_SERVER"),
      database,
      port: port ? Number(port) : undefined,
      user: this.requiredEnv("DB1_COLLECTION_USER"),
      password: this.requiredEnv("DB1_COLLECTION_PASS", false),
      connectionTimeout: 8000,
      requestTimeout: 8000,
      options: { encrypt: false, trustServerCertificate: true },
    });
    try {
      await pool.connect();
      return await read(pool);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException("The DB1 read-only query could not complete.");
    } finally {
      await pool.close().catch(() => undefined);
    }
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
      database,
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
