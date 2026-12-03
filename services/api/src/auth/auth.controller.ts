import {
  Body, Controller, Get, Header, Headers, HttpCode, NotFoundException, Param, Post, Req, Res,
  UnsupportedMediaTypeException, UseGuards,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { IsNotEmpty, IsString, MaxLength } from "class-validator";
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from "./auth.constants";
import { AuthService } from "./auth.service";
import { AuthenticatedRequest, JwtAuthGuard } from "./jwt-auth.guard";
import { SYSTEM_PROMPTS, type SystemPromptAgent } from "../system_prompt";

interface SessionCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
}

interface AuthResponse {
  cookie(name: string, value: string, options: SessionCookieOptions & { maxAge: number }): void;
  clearCookie(name: string, options: SessionCookieOptions): void;
}

class LoginDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2)
  groupId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  userId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  password: string;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: ConfigService) {}

  @Get("factory-groups")
  @Header("Cache-Control", "no-store")
  factoryGroups() {
    return this.auth.factoryGroups();
  }

  @Post("login")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async login(
    @Body() body: LoginDto,
    @Headers("content-type") contentType: string | undefined,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    this.requireJson(contentType);
    const result = await this.auth.login(body.groupId, body.userId, body.password);
    response.cookie(SESSION_COOKIE, result.accessToken, {
      ...this.cookieOptions(),
      maxAge: SESSION_TTL_SECONDS * 1000,
    });
    return result;
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @Header("Cache-Control", "no-store")
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }

  @Get("agent-session/:agent")
  @UseGuards(JwtAuthGuard)
  @Header("Cache-Control", "no-store")
  agentSession(@Req() request: AuthenticatedRequest, @Param("agent") agent: string) {
    if (!Object.hasOwn(SYSTEM_PROMPTS, agent)) {
      throw new NotFoundException("Unknown agent prompt");
    }

    return { session: request.user, systemPrompt: SYSTEM_PROMPTS[agent as SystemPromptAgent] };
  }

  @Post("logout")
  @HttpCode(204)
  @Header("Cache-Control", "no-store")
  logout(@Headers("content-type") contentType: string | undefined, @Res({ passthrough: true }) response: AuthResponse) {
    this.requireJson(contentType);
    response.clearCookie(SESSION_COOKIE, this.cookieOptions());
  }

  private cookieOptions(): SessionCookieOptions {
    const override = this.config.get<string>("AUTH_COOKIE_SECURE");
    const secure = override === undefined
      ? this.config.get<string>("NODE_ENV") === "production"
      : override !== "false";
    return { httpOnly: true, sameSite: "lax", path: "/", secure };
  }

  private requireJson(contentType: string | undefined): void {
    if (contentType?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      throw new UnsupportedMediaTypeException("Expected application/json");
    }
  }
}
