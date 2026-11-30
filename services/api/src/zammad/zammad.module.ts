import { Controller, Get, Header, Module, Param, Req, UseGuards } from "@nestjs/common";
import { requireGlobalAdmin } from "../admin/admin-access";
import { AuthModule } from "../auth/auth.module";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { ZammadService } from "./zammad.service";

@Controller("zammad/tickets")
@UseGuards(JwtAuthGuard)
class ZammadController {
  constructor(private readonly zammad: ZammadService) {}

  @Get(":number/summary")
  @Header("Cache-Control", "no-store")
  summary(@Req() request: AuthenticatedRequest, @Param("number") number: string) {
    requireGlobalAdmin(request);
    return this.zammad.summarize(number);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ZammadController],
  providers: [ZammadService],
})
export class ZammadModule {}
