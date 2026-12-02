import {
  BadRequestException, Body, Controller, Delete, Get,
  NotFoundException, Param, ParseIntPipe, Post, Put, Req, UseGuards,
} from "@nestjs/common";
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { AuthService } from "../auth/auth.service";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";
import { requireGlobalAdmin } from "./admin-access";

class UserScopeDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  divisionId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  factoryId?: number | null;
}

class UpdateHomeDto extends UserScopeDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  displayName?: string;
}

class AddFactoryUserDto {
  @Matches(/^\d{2}$/)
  groupId!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  userId!: string;
}

class GrantRoleDto extends UserScopeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  roleCode: string;
}

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  home_factory_id: number | null;
  home_division_id: number | null;
  is_active: boolean;
  group_id: string | null;
  user_id: string | null;
}

interface RoleGrant {
  id: number;
  role: string;
  divisionId: number | null;
  factoryId: number | null;
}

@Controller("admin/users")
@UseGuards(JwtAuthGuard)
export class AdminUsersController {
  constructor(private readonly db: DbService, private readonly auth: AuthService) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    const result = await (await this.db.jarvis).request().query<[UserRow, RoleGrant & { userId: number }]>(`
      SELECT u.id, u.username, u.display_name, u.home_factory_id, u.home_division_id, u.is_active,
             i.group_id, i.user_id
      FROM dbo.users u LEFT JOIN dbo.user_identities i ON i.jarvis_user_id = u.id ORDER BY u.username;

      SELECT ur.id, ur.user_id AS userId, r.code AS role, ur.division_id AS divisionId,
             ur.factory_id AS factoryId
      FROM dbo.user_roles ur JOIN dbo.roles r ON r.id = ur.role_id
      ORDER BY ur.id;
    `);
    const rolesByUser = new Map<number, RoleGrant[]>();
    for (const { userId, ...role } of result.recordsets[1]) {
      const roles = rolesByUser.get(userId) ?? [];
      roles.push(role);
      rolesByUser.set(userId, roles);
    }
    return result.recordset.map((user) => ({ ...user, roles: rolesByUser.get(user.id) ?? [] }));
  }

  @Get("options")
  async options(@Req() request: AuthenticatedRequest) {
    const currentUserId = requireGlobalAdmin(request);
    type Scope = { id: number; code: string; name: string; active: boolean };
    const result = await (await this.db.jarvis).request().query<[
      Scope, Scope, { factoryId: number; divisionId: number }, { code: string; description: string | null }
    ]>(`
      SELECT id, code, name, is_active AS active FROM dbo.factories ORDER BY code;
      SELECT id, code, name, is_active AS active FROM dbo.divisions ORDER BY code;
      SELECT factory_id AS factoryId, division_id AS divisionId FROM dbo.factory_divisions;
      SELECT code, description FROM dbo.roles ORDER BY code;
    `);
    const [factories, divisions, pairs, roles] = result.recordsets;
    return { currentUserId, factories, divisions, pairs, roles };
  }

  @Post()
  add(@Req() request: AuthenticatedRequest, @Body() body: AddFactoryUserDto) {
    const actor = requireGlobalAdmin(request);
    const userId = body.userId.trim();
    if (!userId) throw new BadRequestException("Enter a factory User ID.");
    return this.auth.addFactoryAccount(body.groupId, userId, actor);
  }

  @Put(":id/home")
  async setHome(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number, @Body() body: UpdateHomeDto) {
    const actor = requireGlobalAdmin(request);
    const displayName = body.displayName?.trim();
    if (displayName === "") throw new BadRequestException("Enter a display name.");
    await this.db.transaction(async (transaction) => {
      const result = await transaction.request().query`
        UPDATE dbo.users
        SET home_factory_id = CASE WHEN ${body.factoryId !== undefined} = 1 THEN ${body.factoryId ?? null} ELSE home_factory_id END,
            home_division_id = CASE WHEN ${body.divisionId !== undefined} = 1 THEN ${body.divisionId ?? null} ELSE home_division_id END,
            is_active = COALESCE(${body.isActive ?? null}, is_active),
            display_name = COALESCE(${displayName ?? null}, display_name)
        WHERE id = ${id}
      `;
      if (!result.rowsAffected[0]) throw new NotFoundException("User not found");
      await this.db.audit(transaction, actor, "user_home", id, "update");
    }).catch(this.rethrowScopeError);
    return { ok: true };
  }

  @Post(":id/roles")
  async grant(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number, @Body() body: GrantRoleDto) {
    const actor = requireGlobalAdmin(request);
    const factoryId = body.factoryId ?? null;
    const divisionId = body.divisionId ?? null;
    await this.db.transaction(async (transaction) => {
      const target = await transaction.request().query`
        SELECT id FROM dbo.users WITH (UPDLOCK, HOLDLOCK) WHERE id = ${id}
      `;
      if (!target.recordset.length) throw new NotFoundException("User not found");
      const roles = await transaction.request().query<{ id: number }>`
        SELECT id FROM dbo.roles WHERE code = ${body.roleCode}
      `;
      const roleId = roles.recordset[0]?.id;
      if (!roleId) throw new BadRequestException("Unknown role code");

      const result = await transaction.request().query`
        INSERT INTO dbo.user_roles (user_id, role_id, division_id, factory_id, granted_by)
        SELECT ${id}, ${roleId}, ${divisionId}, ${factoryId}, ${actor}
        WHERE NOT EXISTS (
          SELECT 1 FROM dbo.user_roles WHERE user_id = ${id} AND role_id = ${roleId}
            AND (division_id = ${divisionId} OR (division_id IS NULL AND ${divisionId} IS NULL))
            AND (factory_id = ${factoryId} OR (factory_id IS NULL AND ${factoryId} IS NULL))
        )
      `;
      if (result.rowsAffected[0]) await this.db.audit(transaction, actor, "user_role", id, "grant");
    }).catch(this.rethrowScopeError);
    return { ok: true };
  }

  @Delete(":id/roles/:roleRowId")
  async revoke(
    @Req() request: AuthenticatedRequest,
    @Param("id", ParseIntPipe) id: number,
    @Param("roleRowId", ParseIntPipe) roleRowId: number,
  ) {
    const actor = requireGlobalAdmin(request);
    await this.db.transaction(async (transaction) => {
      const result = await transaction.request().query`
        DELETE FROM dbo.user_roles WHERE id = ${roleRowId} AND user_id = ${id}
      `;
      if (!result.rowsAffected[0]) throw new NotFoundException("Role grant not found");
      await this.db.audit(transaction, actor, "user_role", id, "revoke");
    });
    return { ok: true };
  }

  private rethrowScopeError(error: unknown): never {
    if (typeof error === "object" && error && "number" in error && error.number === 547) {
      throw new BadRequestException("Invalid factory or division scope");
    }
    throw error;
  }
}
