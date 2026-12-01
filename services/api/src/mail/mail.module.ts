import { Controller, Get, Header, Module, Param, Req, UseGuards } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AuthenticatedRequest, JwtAuthGuard } from "../auth/jwt-auth.guard";
import { MailService } from "./mail.service";

@Controller("mail/inbox")
@UseGuards(JwtAuthGuard)
class MailController {
  constructor(private readonly mail: MailService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  inbox(@Req() request: AuthenticatedRequest) {
    return this.mail.inbox(request.user?.sub);
  }

  @Get(":validity/:uid")
  @Header("Cache-Control", "no-store")
  message(
    @Req() request: AuthenticatedRequest,
    @Param("validity") validity: string,
    @Param("uid") uid: string,
  ) {
    return this.mail.message(request.user?.sub, validity, uid);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [MailController],
  providers: [MailService],
})
export class MailModule {}
