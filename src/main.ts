import 'dotenv/config';

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { getResolvedCorsOrigins } from './config/cors-origins';
import { configureHttpMiddleware } from './app-configuration';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureHttpMiddleware(app);
  // eslint-disable-next-line no-console
  console.log(`CORS allowed origins: ${getResolvedCorsOrigins().join(', ')}`);
  app.useWebSocketAdapter(new IoAdapter(app));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('Kanban API')
    .setDescription('API documentation for Kanban backend')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  await app.listen(3500);
  const url = await app.getUrl();
  // eslint-disable-next-line no-console
  console.log(`Application is running on: ${url}`);
}

bootstrap();
