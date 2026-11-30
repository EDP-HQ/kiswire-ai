import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { requireGlobalAdmin } from "./admin-access";
import { AdminDataService } from "./admin-data.service";

@Controller("admin/data")
@UseGuards(JwtAuthGuard)
export class AdminDataController {
  constructor(private readonly data: AdminDataService) {}

  @Get()
  catalog(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return this.data.catalog();
  }

  @Get(":table")
  list(
    @Req() request: AuthenticatedRequest,
    @Param("table") table: string,
    @Query("offset") offset: unknown,
    @Query("limit") limit: unknown,
  ) {
    requireGlobalAdmin(request);
    return this.data.list(table, offset, limit);
  }

  @Get(":table/:key")
  get(@Req() request: AuthenticatedRequest, @Param("table") table: string, @Param("key") key: string) {
    requireGlobalAdmin(request);
    return this.data.get(table, key);
  }

  @Post(":table")
  create(@Req() request: AuthenticatedRequest, @Param("table") table: string, @Body() body: unknown) {
    return this.data.create(table, body, requireGlobalAdmin(request));
  }

  @Patch(":table/:key")
  update(
    @Req() request: AuthenticatedRequest,
    @Param("table") table: string,
    @Param("key") key: string,
    @Body() body: unknown,
  ) {
    return this.data.update(table, key, body, requireGlobalAdmin(request));
  }
}
