import { HttpException, Injectable } from '@nestjs/common';
import { CardsService } from '../cards/cards.service';
import { Permission } from '../permissions/permissions.constants';
import { PermissionsService } from '../permissions/permissions.service';
import {
  ActionExecutionResult,
  AI_INTENT_ALLOWLIST,
  AiIntent,
  AiIntentType,
} from './ai.types';
import { intentPayloadSchemas } from './llm.schema';

/** Append position; CardsService.move clamps this to the end of the target column. */
const APPEND_ORDER = 1_000_000;

const INTENT_PERMISSION: Record<AiIntentType, Permission> = {
  create_card: 'card:create',
  update_card: 'card:update',
  move_card: 'card:move',
  set_deadline: 'card:update',
  add_comment: 'comment:create',
};

@Injectable()
export class ActionEngineService {
  constructor(
    private readonly cardsService: CardsService,
    private readonly permissionsService: PermissionsService,
  ) {}

  async execute(
    intents: AiIntent[],
    userId: string,
    boardId: string,
  ): Promise<ActionExecutionResult[]> {
    const results: ActionExecutionResult[] = [];
    for (const intent of intents) {
      results.push(await this.executeOne(intent, userId, boardId));
    }
    return results;
  }

  private async executeOne(
    intent: AiIntent,
    userId: string,
    boardId: string,
  ): Promise<ActionExecutionResult> {
    if (!this.isAllowed(intent.type)) {
      return this.rejected(intent.type, `Intent “${intent.type}” is not in the v1 allowlist`);
    }

    const parsed = intentPayloadSchemas[intent.type].safeParse(intent.payload);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid intent payload';
      return this.rejected(intent.type, message);
    }

    try {
      const scopeError = await this.assertSameBoard(intent.type, parsed.data, boardId);
      if (scopeError) {
        return this.rejected(intent.type, scopeError);
      }

      const permission = INTENT_PERMISSION[intent.type];
      const allowed = await this.permissionsService.hasPermission(userId, boardId, permission);
      if (!allowed) {
        return this.rejected(intent.type, `Missing permission ${permission}`);
      }

      const entityId = await this.dispatch(intent.type, parsed.data, userId);
      return { type: intent.type, status: 'executed', entityId };
    } catch (error) {
      if (error instanceof HttpException) {
        return this.rejected(intent.type, error.message);
      }
      return this.rejected(intent.type, 'Action failed');
    }
  }

  private async assertSameBoard(
    type: AiIntentType,
    payload: Record<string, unknown>,
    boardId: string,
  ): Promise<string | null> {
    if (type === 'create_card') {
      const columnBoardId = await this.permissionsService.resolveBoardIdFromColumn(
        String(payload.columnId),
      );
      return columnBoardId === boardId ? null : 'Column is not on this board';
    }

    const cardBoardId = await this.permissionsService.resolveBoardIdFromCard(
      String(payload.cardId),
    );
    if (cardBoardId !== boardId) {
      return 'Card is not on this board';
    }

    if (type === 'move_card') {
      const columnBoardId = await this.permissionsService.resolveBoardIdFromColumn(
        String(payload.targetColumnId),
      );
      if (columnBoardId !== boardId) {
        return 'Target column is not on this board';
      }
    }

    return null;
  }

  private async dispatch(
    type: AiIntentType,
    payload: Record<string, unknown>,
    userId: string,
  ): Promise<string> {
    if (type === 'create_card') {
      const hasDeadline =
        payload.startDate !== undefined || payload.endDate !== undefined;
      const card = await this.cardsService.create(
        {
          columnId: String(payload.columnId),
          title: String(payload.title),
          description: optionalString(payload.description),
          priority: optionalPriority(payload.priority),
          assigneeId: optionalString(payload.assigneeId),
          deadline: hasDeadline ? parseDeadline(payload) : undefined,
        },
        userId,
      );
      return card.id;
    }

    if (type === 'update_card') {
      const card = await this.cardsService.update(
        String(payload.cardId),
        {
          title: optionalString(payload.title),
          description: optionalString(payload.description),
          priority: optionalPriority(payload.priority),
          assigneeId: optionalString(payload.assigneeId),
        },
        userId,
      );
      return card.id;
    }

    if (type === 'move_card') {
      const card = await this.cardsService.move(
        String(payload.cardId),
        {
          targetColumnId: String(payload.targetColumnId),
          newOrder: APPEND_ORDER,
        },
        userId,
      );
      return card.id;
    }

    if (type === 'set_deadline') {
      const deadline = parseDeadline(payload);
      const card = await this.cardsService.update(
        String(payload.cardId),
        { deadline },
        userId,
      );
      return card.id;
    }

    const card = await this.cardsService.addComment(
      String(payload.cardId),
      { text: String(payload.text) },
      userId,
    );
    return card.id;
  }

  private isAllowed(type: string): type is AiIntentType {
    return (AI_INTENT_ALLOWLIST as readonly string[]).includes(type);
  }

  private rejected(type: string, reason: string): ActionExecutionResult {
    return { type, status: 'rejected', reason };
  }
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function optionalPriority(value: unknown): 'low' | 'medium' | 'high' | undefined {
  if (value === 'low' || value === 'medium' || value === 'high') return value;
  return undefined;
}

function parseDeadline(payload: Record<string, unknown>): {
  startDate?: Date;
  endDate?: Date;
} {
  const startDate = parseIsoDate(payload.startDate);
  const endDate = parseIsoDate(payload.endDate);
  if (!startDate && !endDate) {
    throw new HttpException('set_deadline requires startDate or endDate', 400);
  }
  if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
    throw new HttpException('endDate cannot be earlier than startDate', 400);
  }
  return {
    startDate,
    endDate,
  };
}

function parseIsoDate(value: unknown): Date | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') {
    throw new HttpException('Deadline must be an ISO 8601 string', 400);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new HttpException('Deadline must be an ISO 8601 string', 400);
  }
  return date;
}
