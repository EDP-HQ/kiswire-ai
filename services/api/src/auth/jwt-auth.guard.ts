import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { timingSafeEqual } from "node:crypto";
import { SESSION_COOKIE } from "./auth.constants";
import { AuthService, UserSession } from "./auth.service";

const ALLOW_SERVICE_TOKEN = Symbol("allowServiceToken");
export const AllowServiceToken = () => SetMetadata(ALLOW_SERVICE_TOKEN, true);

export interface AuthenticatedRequest {
  headers: { authorization?: string; cookie?: string };
  user: UserSession | null;
  sessionToken?: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearer = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? "")?.[1];
    if (!bearer && request.headers.authorization) throw new UnauthorizedException();

    if (bearer && this.reflector.get<boolean>(ALLOW_SERVICE_TOKEN, context.getHandler()) &&
        this.isServiceToken(bearer)) {
      request.user = null;
      return true;
    }

    const cookiePrefix = SESSION_COOKIE + "=";
    const cookie = request.headers.cookie?.split(";")
      .map((entry) => entry.trim())
      .find((entry) => entry.startsWith(cookiePrefix));
    const token = bearer ?? cookie?.slice(cookiePrefix.length);
    if (!token) throw new UnauthorizedException();

    request.user = await this.auth.authenticate(token);
    request.sessionToken = token;
    return true;
  }

  private isServiceToken(token: string): boolean {
    const configured = this.config.get<string>("SERVICE_TOKEN");
    if (!configured) return false;
    const supplied = Buffer.from(token);
    const expected = Buffer.from(configured);
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  }
}
