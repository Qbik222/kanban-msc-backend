import { Body, Controller, HttpException, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BoardPermissionGuard, RequirePermissions } from '../permissions';
import { AiService } from './ai.service';
import { AiChatRequestDto } from './dto/chat-request.dto';
import { AiChatResponseDto } from './dto/chat-response.dto';

@ApiTags('ai')
@Controller('ai')
@UseGuards(JwtAuthGuard, BoardPermissionGuard)
@ApiBearerAuth()
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('boards/:boardId/chat')
  @ApiOperation({
    summary: 'Chat with the board AI assistant (Gemini intents executed via CardsService + RBAC)',
  })
  @ApiBody({ type: AiChatRequestDto })
  @ApiResponse({ status: 200, description: 'Assistant reply', type: AiChatResponseDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Board not found' })
  @ApiResponse({ status: 502, description: 'LLM provider request failed' })
  @ApiResponse({ status: 503, description: 'LLM is not configured' })
  @RequirePermissions('board:read')
  async chat(
    @Req() req: { user: { userId: string } },
    @Param('boardId') boardId: string,
    @Body() dto: AiChatRequestDto,
  ): Promise<AiChatResponseDto> {
    return this.aiService.chat(boardId, req.user.userId, dto);
  }

  @Post('boards/:boardId/chat/stream')
  @ApiOperation({
    summary: 'Stream the assistant reply as SSE, then a done event with executed intents',
  })
  @ApiProduces('text/event-stream')
  @ApiBody({ type: AiChatRequestDto })
  @ApiResponse({ status: 200, description: 'SSE: reply.delta, then done (AiChatResponseDto)' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Board not found' })
  @ApiResponse({ status: 502, description: 'LLM provider request failed (before the stream starts)' })
  @ApiResponse({ status: 503, description: 'LLM is not configured (before the stream starts)' })
  @RequirePermissions('board:read')
  async chatStream(
    @Req() req: { user: { userId: string } },
    @Param('boardId') boardId: string,
    @Body() dto: AiChatRequestDto,
    @Res() res: Response,
  ): Promise<void> {
    let started = false;

    const writeEvent = (event: string, data: unknown): boolean => {
      if (res.writableEnded || res.destroyed) return false;
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        return true;
      } catch {
        return false;
      }
    };

    try {
      for await (const event of this.aiService.chatStream(boardId, req.user.userId, dto)) {
        if (!started) {
          res.status(200);
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('Connection', 'keep-alive');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders();
          started = true;
        }

        const wrote =
          event.type === 'delta'
            ? writeEvent('reply.delta', { text: event.text })
            : writeEvent('done', event.payload);
        if (!wrote) break;
      }
    } catch (error) {
      const message =
        error instanceof HttpException ? error.message : 'LLM provider request failed';

      if (!started) {
        const status = error instanceof HttpException ? error.getStatus() : 502;
        res.status(status).json({ statusCode: status, message });
        return;
      }

      writeEvent('error', { message });
    } finally {
      if (started && !res.writableEnded) {
        res.end();
      }
    }
  }
}
