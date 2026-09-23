import { Injectable } from '@nestjs/common';
import { BoardsService } from '../boards/boards.service';
import { BoardDetailsResponseDto } from '../boards/dto/board-details-response.dto';
import { CardResponseDto } from '../boards/dto/card-response.dto';
import { BoardContextCard, BoardContextSnapshot } from './ai.types';

const MAX_CARDS = 50;
const MAX_DESCRIPTION_CHARS = 280;
const MAX_COMMENTS_PER_CARD = 3;
const MAX_COMMENT_CHARS = 160;

@Injectable()
export class ContextAggregatorService {
  constructor(private readonly boardsService: BoardsService) {}

  async aggregate(
    boardId: string,
    userId: string,
    focusedCardId?: string,
  ): Promise<BoardContextSnapshot> {
    const board = await this.boardsService.findOne(boardId, userId);
    return this.toSnapshot(board, focusedCardId);
  }

  private toSnapshot(
    board: BoardDetailsResponseDto,
    focusedCardId?: string,
  ): BoardContextSnapshot {
    const columns = (board.columns ?? []).map((column) => ({
      id: column.id,
      title: column.title,
      order: column.order,
    }));

    const flatCards: Array<{ card: CardResponseDto; columnTitle: string }> = [];
    for (const column of board.columns ?? []) {
      for (const card of column.cards ?? []) {
        flatCards.push({ card, columnTitle: column.title });
      }
    }

    const totalCardCount = flatCards.length;
    const prioritized = this.prioritizeCards(flatCards, focusedCardId).slice(0, MAX_CARDS);

    const cards: BoardContextCard[] = prioritized.map(({ card, columnTitle }) =>
      this.mapCard(card, columnTitle),
    );

    return {
      boardId: board.id,
      boardTitle: board.title,
      columns,
      cards,
      focusedCardId,
      totals: {
        columnCount: columns.length,
        cardCount: totalCardCount,
        includedCardCount: cards.length,
      },
    };
  }

  private prioritizeCards(
    flatCards: Array<{ card: CardResponseDto; columnTitle: string }>,
    focusedCardId?: string,
  ): Array<{ card: CardResponseDto; columnTitle: string }> {
    if (!focusedCardId) return flatCards;

    const focused = flatCards.filter((item) => item.card.id === focusedCardId);
    const rest = flatCards.filter((item) => item.card.id !== focusedCardId);
    return [...focused, ...rest];
  }

  private mapCard(card: CardResponseDto, columnTitle: string): BoardContextCard {
    const description = (card.description ?? '').slice(0, MAX_DESCRIPTION_CHARS);
    const comments = [...(card.comments ?? [])]
      .sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return bTime - aTime;
      })
      .slice(0, MAX_COMMENTS_PER_CARD)
      .map((comment) => ({
        text: (comment.text ?? '').slice(0, MAX_COMMENT_CHARS),
        authorName: comment.author?.name,
        createdAt: comment.createdAt
          ? new Date(comment.createdAt).toISOString()
          : undefined,
      }));

    return {
      id: card.id,
      title: card.title,
      description,
      columnId: card.columnId,
      columnTitle,
      priority: card.priority,
      taskComplete: card.taskComplete,
      assigneeId: card.assigneeId,
      deadline: card.deadline
        ? {
            startDate: card.deadline.startDate
              ? new Date(card.deadline.startDate).toISOString()
              : undefined,
            endDate: card.deadline.endDate
              ? new Date(card.deadline.endDate).toISOString()
              : undefined,
          }
        : undefined,
      recentComments: comments,
    };
  }
}
