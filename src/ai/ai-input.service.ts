import { BadRequestException, Injectable } from '@nestjs/common';
import { AiChatRequestDto } from './dto/chat-request.dto';

export interface NormalizedAiInput {
  message: string;
  focusedCardId?: string;
}

@Injectable()
export class AiInputService {
  normalize(dto: AiChatRequestDto): NormalizedAiInput {
    const message = dto.message?.trim() ?? '';
    if (!message) {
      throw new BadRequestException('message must not be empty');
    }

    return {
      message,
      focusedCardId: dto.focusedCardId,
    };
  }
}
