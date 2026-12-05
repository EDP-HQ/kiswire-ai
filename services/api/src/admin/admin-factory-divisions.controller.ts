import { BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";
import { requireGlobalAdmin } from "./admin-access";

type Pair = { factoryId: number; divisionId: number };
type Choice = { id: number; code: string; name: string; active: boolean };
const validId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;

function readPair(input: unknown): Pair {
  const data = input as { factoryId?: unknown; divisionId?: unknown } | null;
  if (!validId(data?.factoryId) || !validId(data?.divisionId)) throw new BadRequestException("Choose a factory and division.");
  return { factoryId: data.factoryId, divisionId: data.divisionId };
}

@Controller("admin/factory-divisions")
@UseGuards(JwtAuthGuard)
export class AdminFactoryDivisionsController {
  constructor(private readonly db: DbService) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    const { recordsets } = await (await this.db.jarvis).request().query<[Choice, Choice, Pair]>`
      SELECT id, code, name, is_active AS active FROM dbo.factories ORDER BY name, code;
      SELECT id, code, name, is_active AS active FROM dbo.divisions ORDER BY name, code;
      SELECT fd.factory_id AS factoryId, fd.division_id AS divisionId
      FROM dbo.factory_divisions fd JOIN dbo.factories f ON f.id = fd.factory_id
      JOIN dbo.divisions d ON d.id = fd.division_id ORDER BY f.name, d.name;
    `;
    const [factories, divisions, links] = recordsets;
    return { factories, divisions, links };
  }

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() input: unknown) {
    const actor = requireGlobalAdmin(request);
    return this.save(readPair(input), actor);
  }

  @Patch(":factoryId/:divisionId")
  update(@Req() request: AuthenticatedRequest, @Body() input: unknown,
    @Param("factoryId", ParseIntPipe) factoryId: number, @Param("divisionId", ParseIntPipe) divisionId: number) {
    const actor = requireGlobalAdmin(request);
    const original = readPair({ factoryId, divisionId });
    const next = readPair(input);
    if (original.factoryId === next.factoryId && original.divisionId === next.divisionId) {
      throw new BadRequestException("Choose a different factory or division.");
    }
    return this.save(next, actor, original);
  }

  private async save(pair: Pair, actor: number, original?: Pair) {
    const { factoryId, divisionId } = pair;
    try {
      return await this.db.transaction(async transaction => {
        const active = await transaction.request().query`
          SELECT 1 AS valid FROM dbo.factories f WITH (HOLDLOCK) CROSS JOIN dbo.divisions d WITH (HOLDLOCK)
          WHERE f.id = ${factoryId} AND d.id = ${divisionId} AND f.is_active = 1 AND d.is_active = 1
        `;
        if (!active.recordset.length) throw new BadRequestException("Choose an active factory and division.");

        if (original) {
          const homes = await transaction.request().query`
            SELECT TOP (1) id FROM dbo.users WITH (HOLDLOCK)
            WHERE home_factory_id = ${original.factoryId} AND home_division_id = ${original.divisionId}
          `;
          if (homes.recordset.length) throw new ConflictException("This link is a user's home factory and division. Add a new link instead.");
          const updated = await transaction.request().query`
            UPDATE dbo.factory_divisions SET factory_id = ${factoryId}, division_id = ${divisionId}
            WHERE factory_id = ${original.factoryId} AND division_id = ${original.divisionId}
          `;
          if (!updated.rowsAffected[0]) throw new NotFoundException("This factory division no longer exists.");
        } else {
          await transaction.request().query`
            INSERT INTO dbo.factory_divisions (factory_id, division_id) VALUES (${factoryId}, ${divisionId})
          `;
        }

        await transaction.request().query`
          INSERT INTO dbo.audit_log (user_id, factory_id, division_id, entity, entity_id, action, detail)
          VALUES (${actor}, ${factoryId}, ${divisionId}, 'factory_divisions', ${`${factoryId}:${divisionId}`},
            ${original ? "update" : "create"}, ${JSON.stringify({ previous: original ?? null, current: pair })})
        `;
        return pair;
      });
    } catch (error) {
      const number = (error as { number?: number } | null)?.number;
      if (number === 2601 || number === 2627) throw new ConflictException("This division is already linked to that factory.");
      if (number === 547) throw new ConflictException("This factory division is in use. Add a new link instead.");
      throw error;
    }
  }
}
