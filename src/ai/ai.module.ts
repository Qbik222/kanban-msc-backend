import { Module } from '@nestjs/common';
import { BoardsModule } from '../boards/boards.module';
import { PermissionsModule } from '../permissions';
import { ActionEngineService } from './action-engine.service';
import { AiAuditService } from './ai-audit.service';
import { AiController } from './ai.controller';
import { AiInputService } from './ai-input.service';
import { AiService } from './ai.service';
import { ContextAggregatorService } from './context-aggregator.service';
import { LlmOrchestratorService } from './llm-orchestrator.service';

@Module({
  imports: [BoardsModule, PermissionsModule],
  controllers: [AiController],
  providers: [
    AiService,
    AiInputService,
    ContextAggregatorService,
    LlmOrchestratorService,
    ActionEngineService,
    AiAuditService,
  ],
  exports: [AiService],
})
export class AiModule {}
