import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // allow the Next.js apps 4000-4020 and OpenJarvis 8000
  app.enableCors({ origin: [/^http:\/\/localhost:(40\d\d|8000)$/], credentials: true });
  await app.listen(9000);
}
bootstrap();
