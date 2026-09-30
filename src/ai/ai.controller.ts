import { Body, Controller, Param, Post, Req, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
}
