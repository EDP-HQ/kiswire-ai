import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { DbService } from "./db/db.service";

@Controller()
export class AppController {
  constructor(private readonly db: DbService) {}

  @Get()
  getRoot() {
    return {
      name: "Factory AI Hub API",
      status: "running",
      version: "1.0.0",
    };
  }

  @Get("health")
  async getHealth() {
    try {
      await (await this.db.jarvis).request().query("SELECT 1 AS healthy");
    } catch {
      throw new ServiceUnavailableException("JARVIS_DB is unavailable");
    }

    return {
      status: "ok",
      service: "Factory AI Hub API",
      database: "JARVIS_DB",
      databaseStatus: "connected",
      timestamp: new Date().toISOString(),
    };
  }
}
