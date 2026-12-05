import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Headers, Param, ParseIntPipe, Post, Req, UseGuards } from "@nestjs/common";
import { requireGlobalAdmin } from "../admin/admin-access";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { DatabaseAssignmentsService } from "./database-assignments.service";

const databaseId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2147483647;

@Controller("database-assignments")
@UseGuards(JwtAuthGuard)
export class DatabaseAssignmentsController {
  constructor(private readonly assignments: DatabaseAssignmentsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return this.assignments.list();
  }

  @Post()
  add(@Req() request: AuthenticatedRequest, @Body() input: unknown, @Headers("x-jarvis-assignments") header: string) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    const data = input as { databaseName?: unknown; factoryId?: unknown; divisionId?: unknown } | null;
    if (typeof data?.databaseName !== "string" || !data.databaseName.trim() || data.databaseName.length > 128 ||
        !databaseId(data.factoryId) || !databaseId(data.divisionId)) {
      throw new BadRequestException("Choose a database, factory and division.");
    }
    return this.assignments.add(data.databaseName, data.factoryId, data.divisionId, actor);
  }

  @Delete(":id")
  remove(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number, @Headers("x-jarvis-assignments") header: string) {
    const actor = requireGlobalAdmin(request);
    if (header !== "1") throw new ForbiddenException();
    if (!databaseId(id)) throw new BadRequestException("Choose an assignment.");
    return this.assignments.remove(id, actor);
  }
}
