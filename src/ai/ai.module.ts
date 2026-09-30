import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BoardsModule } from '../boards/boards.module';
import { CardsModule } from '../cards/cards.module';
import { PermissionsModule } from '../permissions';
import { UsersModule } from '../users/users.module';
import { ActionEngineService } from './action-engine.service';
import { AiAuditLog, AiAuditLogSchema } from './ai-audit-log.schema';
import { AiAuditService } from './ai-audit.service';
import { AiController } from './ai.controller';
import { AiInputService } from './ai-input.service';
import { AiService } from './ai.service';
import { ContextAggregatorService } from './context-aggregator.service';
import { LlmOrchestratorService } from './llm-orchestrator.service';
import { GeminiProvider } from './providers/gemini.provider';
import { GroqProvider } from './providers/groq.provider';
import { LlmGatewayService } from './providers/llm-gateway.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AiAuditLog.name, schema: AiAuditLogSchema }]),
    BoardsModule,
    CardsModule,
    PermissionsModule,
    UsersModule,
  ],
  controllers: [AiController],
  providers: [
    AiService,
    AiInputService,
    ContextAggregatorService,
    GeminiProvider,
    GroqProvider,
    LlmGatewayService,
    LlmOrchestratorService,
    ActionEngineService,
    AiAuditService,
  ],
  exports: [AiService],
})
export class AiModule {}
