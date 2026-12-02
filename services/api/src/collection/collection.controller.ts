import { Controller, ForbiddenException, Get, Headers, Param, Post, Req, UseGuards } from "@nestjs/common";
import { requireGlobalAdmin } from "../admin/admin-access";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { CollectionService } from "./collection.service";

@Controller("collection-runs")
export class CollectionController {
  constructor(private readonly collection: CollectionService) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@Req() request: AuthenticatedRequest) {
    requireGlobalAdmin(request);
    return this.collection.list();
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  run(@Req() request: AuthenticatedRequest, @Headers("x-jarvis-collection") composer: string) {
    const actorId = requireGlobalAdmin(request);
    if (composer !== "1") throw new ForbiddenException();
    return this.collection.run(actorId, request.user!.displayName);
  }

  @Post("internal/:id/source")
  source(@Param("id") id: string, @Headers("authorization") authorization?: string) {
    return this.collection.readSource(id, authorization);
  }

  @Post("internal/:id/summary-start")
  summaryStart(@Param("id") id: string, @Headers("authorization") authorization?: string) {
    return this.collection.startSummary(id, authorization);
  }
}
