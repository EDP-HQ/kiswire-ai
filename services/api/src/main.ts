import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = Number(process.env.API_PORT || 9000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("API_PORT must be an integer from 1 to 65535");
  }
  app.enableShutdownHooks();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Allow local Next.js apps on ports 4000 through 4099 and OpenJarvis on port 8000.
  app.enableCors({ origin: [/^http:\/\/localhost:(40\d\d|8000)$/], credentials: true });
  await app.listen(port);
}
bootstrap();
