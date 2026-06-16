/**
 * Exporte la spec OpenAPI générée (source de vérité) vers openapi.generated.json.
 *   npm run openapi:export
 */
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { writeFileSync } from 'fs';
import { patchNestjsSwagger } from 'nestjs-zod';
import { AppModule } from '../src/app.module';

async function run(): Promise<void> {
  patchNestjsSwagger();
  const app = await NestFactory.create(AppModule, { logger: false });
  const config = new DocumentBuilder()
    .setTitle('ARSODE API')
    .setDescription('API du marketplace ARSODE — Acheter, Vendre, Prospérer.')
    .setVersion('1.0')
    .addBearerAuth()
    .addServer('/api/v1')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  writeFileSync('openapi.generated.json', JSON.stringify(document, null, 2));
  await app.close();
  // eslint-disable-next-line no-console
  console.log('✅ openapi.generated.json écrit');
}

void run();
