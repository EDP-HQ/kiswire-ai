import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get,
  NotFoundException, Param, ParseIntPipe, Post, Put, Req, UseGuards,
} from "@nestjs/common";
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DbService } from "../db/db.service";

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
  constructor(private readonly db: DbService) {}

  @Get()
  async list(@Req() request: AuthenticatedRequest) {
    this.adminId(request);
    const result = await (await this.db.jarvis).request().query<[UserRow, RoleGrant & { userId: number }]>(`
      SELECT id, username, display_name, home_factory_id, home_division_id, is_active
      FROM dbo.users ORDER BY username;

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

  @Put(":id/home")
  async setHome(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number, @Body() body: UpdateHomeDto) {
    const actor = this.adminId(request);
    await this.db.transaction(async (transaction) => {
      const result = await transaction.request().query`
        UPDATE dbo.users
        SET home_factory_id = CASE WHEN ${body.factoryId !== undefined} = 1 THEN ${body.factoryId ?? null} ELSE home_factory_id END,
            home_division_id = CASE WHEN ${body.divisionId !== undefined} = 1 THEN ${body.divisionId ?? null} ELSE home_division_id END,
            is_active = COALESCE(${body.isActive ?? null}, is_active)
        WHERE id = ${id}
      `;
      if (!result.rowsAffected[0]) throw new NotFoundException("User not found");
      await this.db.audit(transaction, actor, "user_home", id, "update");
    }).catch(this.rethrowScopeError);
    return { ok: true };
  }

  @Post(":id/roles")
  async grant(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number, @Body() body: GrantRoleDto) {
    const actor = this.adminId(request);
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
    const actor = this.adminId(request);
    await this.db.transaction(async (transaction) => {
      const result = await transaction.request().query`
        DELETE FROM dbo.user_roles WHERE id = ${roleRowId} AND user_id = ${id}
      `;
      if (!result.rowsAffected[0]) throw new NotFoundException("Role grant not found");
      await this.db.audit(transaction, actor, "user_role", id, "revoke");
    });
    return { ok: true };
  }

  private adminId(request: AuthenticatedRequest): number {
    const user = request.user;
    if (!user?.scopes.some((scope) => scope.role === "it_admin" &&
        scope.divisionId === null && scope.factoryId === null)) {
      throw new ForbiddenException();
    }
    return user.sub;
  }

  private rethrowScopeError(error: unknown): never {
    if (typeof error === "object" && error && "number" in error && error.number === 547) {
      throw new BadRequestException("Invalid factory or division scope");
    }
    throw error;
  }
}
