import { Injectable } from '@nestjs/common';
import { BoardsService } from '../boards/boards.service';
import { BoardDetailsResponseDto } from '../boards/dto/board-details-response.dto';
import { CardResponseDto } from '../boards/dto/card-response.dto';
import { UsersService } from '../users/users.service';
import { BoardContextCard, BoardContextSnapshot } from './ai.types';
import { selectCardIdsForContext } from './card-retriever';

const MAX_DESCRIPTION_CHARS = 280;
const MAX_COMMENTS_PER_CARD = 3;
const MAX_COMMENT_CHARS = 160;

@Injectable()
export class ContextAggregatorService {
  constructor(
    private readonly boardsService: BoardsService,
    private readonly usersService: UsersService,
  ) {}

  async aggregate(
    boardId: string,
    userId: string,
    message: string,
    focusedCardId?: string,
  ): Promise<BoardContextSnapshot> {
    const [board, user] = await Promise.all([
      this.boardsService.findOne(boardId, userId),
      this.usersService.findById(userId),
    ]);
    return this.toSnapshot(board, userId, user.name, message, focusedCardId);
  }

  private toSnapshot(
    board: BoardDetailsResponseDto,
    userId: string,
    userName: string,
    message: string,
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
    const selected = selectCardIdsForContext(
      flatCards.map(({ card, columnTitle }) => ({
        id: card.id,
        title: card.title,
        columnTitle,
        description: card.description ?? '',
        commentTexts: (card.comments ?? []).map((comment) => comment.text ?? ''),
      })),
      message,
      focusedCardId,
    );
    const byId = new Map(flatCards.map((item) => [item.card.id, item]));
    const prioritized = selected.ids
      .map((id) => byId.get(id))
      .filter((item): item is { card: CardResponseDto; columnTitle: string } => !!item);

    const cards: BoardContextCard[] = prioritized.map(({ card, columnTitle }) =>
      this.mapCard(card, columnTitle),
    );

    return {
      boardId: board.id,
      boardTitle: board.title,
      currentUser: {
        id: userId,
        name: userName,
      },
      columns,
      cards,
      focusedCardId,
      totals: {
        columnCount: columns.length,
        cardCount: totalCardCount,
        includedCardCount: cards.length,
        retrievalMode: selected.mode,
      },
    };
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
