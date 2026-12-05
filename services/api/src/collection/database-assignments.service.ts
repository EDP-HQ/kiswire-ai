import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash } from "node:crypto";
import { DbService } from "../db/db.service";

type Scope = { factoryId: number; factoryCode: string; factoryName: string;
  divisionId: number | null; divisionCode: string | null; divisionName: string | null };
type Choice = { id: number; name: string; code: string };
type Assignment = { id: number; databaseName: string; factoryId: number; divisionId: number };

@Injectable()
export class DatabaseAssignmentsService {
  constructor(private readonly db: DbService, private readonly config: ConfigService) {}

  private sourceKey() {
    const server = this.config.get<string>("KSB_SERVER")?.trim().toLowerCase() ?? "";
    const port = this.config.get<string>("KSB_PORT")?.trim() || "1433";
    return createHash("sha256").update(JSON.stringify([server, port])).digest("hex");
  }

  private async availableDatabases() {
    const { databases } = await this.db.discoverKsbCatalog();
    return databases.filter(database => database.status === "available").map(database => database.name);
  }

  async list() {
    const pool = await this.db.jarvis;
    const source = this.sourceKey();
    const [databases, scopes, assignments] = await Promise.all([
      this.availableDatabases(),
      pool.request().query<Scope>`
        SELECT f.id AS factoryId, f.code AS factoryCode, f.name AS factoryName,
               d.id AS divisionId, d.code AS divisionCode, d.name AS divisionName
        FROM dbo.factories f
        LEFT JOIN dbo.factory_divisions fd ON fd.factory_id = f.id
        LEFT JOIN dbo.divisions d ON d.id = fd.division_id AND d.is_active = 1
        WHERE f.is_active = 1 ORDER BY f.name, d.name
      `,
      pool.request().query<Assignment & { factoryName: string; divisionName: string }>`
        SELECT a.id, a.database_name AS databaseName, a.factory_id AS factoryId, a.division_id AS divisionId,
               f.name AS factoryName, d.name AS divisionName
        FROM dbo.it_database_assignments a JOIN dbo.factories f ON f.id = a.factory_id
        JOIN dbo.divisions d ON d.id = a.division_id
        WHERE a.source_key = ${source} ORDER BY a.database_name, f.name, d.name
      `,
    ]);
    const factories = new Map<number, Choice & { divisions: Choice[] }>();
    for (const scope of scopes.recordset) {
      const factory = factories.get(scope.factoryId) ?? {
        id: scope.factoryId, name: scope.factoryName, code: scope.factoryCode, divisions: [],
      };
      if (scope.divisionId !== null && scope.divisionName !== null && scope.divisionCode !== null) {
        factory.divisions.push({ id: scope.divisionId, name: scope.divisionName, code: scope.divisionCode });
      }
      factories.set(factory.id, factory);
    }
    return { databases, factories: [...factories.values()], assignments: assignments.recordset };
  }

  async add(databaseName: string, factoryId: number, divisionId: number, actor: number) {
    const databases = await this.availableDatabases();
    if (!databases.includes(databaseName)) throw new BadRequestException("Choose an available DB1 database.");
    const source = this.sourceKey();
    return this.db.transaction(async transaction => {
      const pair = await transaction.request().query`
        SELECT fd.factory_id FROM dbo.factory_divisions fd WITH (HOLDLOCK)
        JOIN dbo.factories f WITH (HOLDLOCK) ON f.id = fd.factory_id
        JOIN dbo.divisions d WITH (HOLDLOCK) ON d.id = fd.division_id
        WHERE fd.factory_id = ${factoryId} AND fd.division_id = ${divisionId} AND f.is_active = 1 AND d.is_active = 1
      `;
      if (!pair.recordset.length) throw new BadRequestException("Choose an active division assigned to this factory.");

      const result = await transaction.request().query<{ id: number }>`
        INSERT INTO dbo.it_database_assignments (source_key, database_name, factory_id, division_id, created_by)
        OUTPUT INSERTED.id
        SELECT ${source}, ${databaseName}, ${factoryId}, ${divisionId}, ${actor}
        WHERE NOT EXISTS (
          SELECT 1 FROM dbo.it_database_assignments WITH (UPDLOCK, HOLDLOCK)
          WHERE source_key = ${source} AND database_name = ${databaseName}
            AND factory_id = ${factoryId} AND division_id = ${divisionId}
        )
      `;
      const assignment = result.recordset[0];
      if (!assignment) throw new ConflictException("This database is already assigned to that factory and division.");
      await transaction.request().query`
        INSERT INTO dbo.audit_log (user_id, factory_id, division_id, entity, entity_id, action, detail)
        VALUES (${actor}, ${factoryId}, ${divisionId}, 'database_assignment', ${String(assignment.id)}, 'assigned', ${JSON.stringify({ databaseName, source })})
      `;
      return assignment;
    });
  }

  async remove(id: number, actor: number) {
    const source = this.sourceKey();
    return this.db.transaction(async transaction => {
      const { recordset } = await transaction.request().query<Assignment>`
        DELETE FROM dbo.it_database_assignments
        OUTPUT DELETED.id, DELETED.database_name AS databaseName, DELETED.factory_id AS factoryId, DELETED.division_id AS divisionId
        WHERE id = ${id} AND source_key = ${source}
      `;
      const assignment = recordset[0];
      if (!assignment) throw new NotFoundException("Database assignment no longer exists.");
      const { databaseName, factoryId, divisionId } = assignment;
      await transaction.request().query`
        INSERT INTO dbo.audit_log (user_id, factory_id, division_id, entity, entity_id, action, detail)
        VALUES (${actor}, ${factoryId}, ${divisionId}, 'database_assignment', ${String(id)}, 'removed', ${JSON.stringify({ databaseName, source })})
      `;
      return { id };
    });
  }
}
