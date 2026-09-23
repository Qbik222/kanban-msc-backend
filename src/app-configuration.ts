import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import express from 'express';
import * as path from 'path';
import { getEnableCorsOptions } from './config/cors-origins';

/**
 * Shared HTTP middleware for main.ts and e2e (cookie parser + CORS + static uploads).
 */
export function configureHttpMiddleware(app: INestApplication): void {
  app.use(cookieParser());
  app.enableCors(getEnableCorsOptions());
  app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));
}
