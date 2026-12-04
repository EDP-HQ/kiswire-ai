import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Req, UseGuards,
} from "@nestjs/common";
import { AllowServiceToken, AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { UserSession } from "../auth/auth.service";
import { CreateWorkflowDto, ListWorkflowsDto, NewDraftDto, RequestWorkflowDto, SaveVersionDto, UpdateWorkflowDto } from "./workflow.dto";
import { WorkflowsService } from "./workflows.service";

type UserRequest = AuthenticatedRequest & { user: UserSession };

@Controller("workflows")
@UseGuards(JwtAuthGuard)
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  list(
    @Req() request: UserRequest,
    @Query() filters: ListWorkflowsDto,
  ) {
    return this.workflows.list(request.user, filters.divisionId, filters.factoryId);
  }

  @Post()
  create(@Req() request: UserRequest, @Body() body: CreateWorkflowDto) {
    return this.workflows.create(request.user, body);
  }

  @Post("request")
  requestWorkflow(@Req() request: UserRequest, @Body() body: RequestWorkflowDto) {
    return this.workflows.request(request.user, body);
  }

  @Get(":id")
  @AllowServiceToken()
  get(@Req() request: AuthenticatedRequest, @Param("id", ParseIntPipe) id: number) {
    return this.workflows.get(request.user, id);
  }

  @Patch(":id")
  update(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number, @Body() body: UpdateWorkflowDto) {
    return this.workflows.update(request.user, id, body);
  }

  @Get(":id/versions")
  listVersions(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number) {
    return this.workflows.listVersions(request.user, id);
  }

  @Get(":id/versions/:version")
  getVersion(
    @Req() request: UserRequest, @Param("id", ParseIntPipe) id: number,
    @Param("version", ParseIntPipe) version: number,
  ) {
    return this.workflows.getVersion(request.user, id, version);
  }

  @Post(":id/versions")
  newDraft(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number, @Body() body: NewDraftDto) {
    return this.workflows.newDraft(request.user, id, body);
  }

  @Put(":id/versions/:version")
  saveDraft(
    @Req() request: UserRequest, @Param("id", ParseIntPipe) id: number,
    @Param("version", ParseIntPipe) version: number, @Body() body: SaveVersionDto,
  ) {
    return this.workflows.saveDraft(request.user, id, version, body);
  }

  @Post(":id/versions/:version/submit")
  submit(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number, @Param("version", ParseIntPipe) version: number) {
    return this.workflows.submit(request.user, id, version);
  }

  @Post(":id/versions/:version/publish")
  publish(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number, @Param("version", ParseIntPipe) version: number) {
    return this.workflows.publish(request.user, id, version);
  }

  @Post(":id/rollback/:version")
  rollback(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number, @Param("version", ParseIntPipe) version: number) {
    return this.workflows.rollback(request.user, id, version);
  }

  @Delete(":id")
  archive(@Req() request: UserRequest, @Param("id", ParseIntPipe) id: number) {
    return this.workflows.archive(request.user, id);
  }
}
