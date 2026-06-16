import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { patchNestjsSwagger } from 'nestjs-zod';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use(helmet());
  app.setGlobalPrefix('api/v1');

  const origins = config
    .get<string>('CORS_ORIGINS', '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins.length ? origins : true, credentials: true });

  // Sérialise proprement les BigInt (montants FCFA) dans les réponses JSON.
  (BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
    return this.toString();
  };

  // OpenAPI / Swagger — les schémas des DTO Zod sont exposés via nestjs-zod.
  patchNestjsSwagger();
  const swaggerConfig = new DocumentBuilder()
    .setTitle('ARSODE API')
    .setDescription('API du marketplace ARSODE — Acheter, Vendre, Prospérer.')
    .setVersion('1.0')
    .addBearerAuth()
    .addServer('/api/v1')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document); // UI : /docs · JSON : /docs-json

  const port = Number(config.get('PORT', '3000'));
  await app.listen(port);
  new Logger('Bootstrap').log(`ARSODE API démarrée sur le port ${port} (/api/v1 · docs /docs)`);
}

void bootstrap();
