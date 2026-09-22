import { IoAdapter } from '@nestjs/platform-socket.io';
import { Test } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { INestApplication } from '@nestjs/common';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import { io, Socket } from 'socket.io-client';
import { AppModule } from '../src/app.module';
import { setupE2EHttpApp } from './setup-e2e-app';
import { createBoard, createTeam } from './e2e-teams.helpers';

jest.setTimeout(30000);

function waitForSocketEvent<T>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for socket event "${event}"`));
    }, timeoutMs);

    socket.once(event, (payload: T) => {
      clearTimeout(timeout);
      resolve(payload);
    });
  });
}

async function registerAndLogin(app: INestApplication, email: string, password: string, name: string) {
  await request(app.getHttpServer())
    .post('/auth/register')
    .send({ email, password, name })
    .expect(201);

  const loginRes = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password })
    .expect(200);

  return loginRes.body.accessToken as string;
}

describe('Cards E2E', () => {
  let app: INestApplication;
  let dbConnection: Connection;
  let socket: Socket;

  async function setupUserBoardAndJoin(
    email: string,
    password: string,
    name: string,
    boardTitle: string,
  ): Promise<{ token: string; boardId: string }> {
    const token = await registerAndLogin(app, email, password, name);

    const teamId = await createTeam(app, token, `Team ${boardTitle}`);
    const boardId = await createBoard(app, token, boardTitle, teamId);

    const joinedPromise = waitForSocketEvent<{ boardId: string }>(socket, 'board:joined');
    socket.emit('joinBoard', { boardId, token });
    await joinedPromise;

    return { token, boardId };
  }

  async function createColumns(token: string, boardId: string): Promise<{ col1Id: string; col2Id: string }> {
    const col1Res = await request(app.getHttpServer())
      .post('/columns')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Col 1', boardId })
      .expect(201);

    const col2Res = await request(app.getHttpServer())
      .post('/columns')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Col 2', boardId })
      .expect(201);

    return { col1Id: col1Res.body.id as string, col2Id: col2Res.body.id as string };
  }

  async function createCardAndWait(
    token: string,
    columnId: string,
    cardPayload: {
      title: string;
      description?: string;
      deadline?: { startDate: string; endDate: string };
    },
  ): Promise<{ cardId: string; wsPayload: any; httpBody: any }> {
    const cardCreatedP = waitForSocketEvent<any>(socket, 'card:created');

    const body: Record<string, unknown> = {
      title: cardPayload.title,
      columnId,
    };
    if (cardPayload.description !== undefined) {
      body.description = cardPayload.description;
    }
    if (cardPayload.deadline) {
      body.deadline = cardPayload.deadline;
    }

    const httpRes = await request(app.getHttpServer())
      .post('/cards')
      .set('Authorization', `Bearer ${token}`)
      .send(body)
      .expect(201);

    const wsPayload = await cardCreatedP;
    expect(wsPayload.id).toBe(httpRes.body.id);

    return { cardId: httpRes.body.id as string, wsPayload, httpBody: httpRes.body };
  }

  async function updateCardAndWait(token: string, cardId: string, updatePayload: any): Promise<any> {
    const cardUpdatedP = waitForSocketEvent<any>(socket, 'card:updated');

    const httpRes = await request(app.getHttpServer())
      .patch(`/cards/${cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send(updatePayload)
      .expect(200);

    const wsPayload = await cardUpdatedP;
    expect(wsPayload.id).toBe(cardId);
    return { wsPayload, httpBody: httpRes.body };
  }

  async function moveCardAndWait(
    token: string,
    cardId: string,
    movePayload: { targetColumnId: string; newOrder: number },
  ): Promise<any> {
    const movedP = waitForSocketEvent<any>(socket, 'card:moved');

    await request(app.getHttpServer())
      .patch(`/cards/${cardId}/move`)
      .set('Authorization', `Bearer ${token}`)
      .send(movePayload)
      .expect(200);

    return movedP;
  }

  async function addCommentAndWait(token: string, cardId: string, text: string): Promise<any> {
    const commentAddedP = waitForSocketEvent<any>(socket, 'comment:added');

    const httpRes = await request(app.getHttpServer())
      .post(`/cards/${cardId}/comments`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text })
      .expect(201);

    const wsPayload = await commentAddedP;
    expect(wsPayload.id).toBe(cardId);
    expect(wsPayload.comments?.length).toBeGreaterThanOrEqual(1);

    return { wsPayload, httpBody: httpRes.body };
  }

  async function deleteCommentAndWait(token: string, cardId: string, commentId: string): Promise<any> {
    const cardUpdatedP = waitForSocketEvent<any>(socket, 'card:updated');

    await request(app.getHttpServer())
      .delete(`/cards/${cardId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const wsPayload = await cardUpdatedP;
    expect(wsPayload.id).toBe(cardId);
    return wsPayload;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    setupE2EHttpApp(app);
    app.useWebSocketAdapter(new IoAdapter(app));

    await app.init();
    dbConnection = app.get<Connection>(getConnectionToken());

    const httpServer: any = await app.listen(0);
    const address = httpServer?.address?.();
    const port = address?.port;
    if (!port) throw new Error('Could not determine random server port');

    socket = io(`http://localhost:${port}`, {
      transports: ['websocket'],
      forceNew: true,
    });

    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', (err: any) => reject(err));
    });
  });

  beforeEach(async () => {
    if (dbConnection && dbConnection.readyState === 1) {
      await dbConnection.collection('cards').deleteMany({});
      await dbConnection.collection('columns').deleteMany({});
      await dbConnection.collection('boards').deleteMany({});
      await dbConnection.collection('boardmembers').deleteMany({});
      await dbConnection.collection('teammembers').deleteMany({});
      await dbConnection.collection('teams').deleteMany({});
      await dbConnection.collection('refreshsessions').deleteMany({});
      await dbConnection.collection('users').deleteMany({});
    }
  });

  afterAll(async () => {
    if (socket?.connected) socket.disconnect();
    if (dbConnection && dbConnection.readyState !== 0) {
      await dbConnection.dropDatabase();
      await dbConnection.close();
    }
    await app.close();
  });

  it('API-11: joinBoard => ws board:joined', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_01@example.com',
      'password123',
      'TC Cards 01',
      'Board for cards e2e (API-11)',
    );

    expect(token).toBeTruthy();
    expect(boardId).toBeTruthy();
  });

  it('API-12: POST /columns x2 (create columns)', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_02@example.com',
      'password123',
      'TC Cards 02',
      'Board for cards e2e (API-12)',
    );

    const { col1Id, col2Id } = await createColumns(token, boardId);

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(boardSnapshot.body.columns).toHaveLength(2);
    expect(boardSnapshot.body.columns[0].id).toBe(col1Id);
    expect(boardSnapshot.body.columns[1].id).toBe(col2Id);
  });

  it('API-13: POST /cards (with deadline) => ws card:created and card exists in GET /boards/:id', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_03@example.com',
      'password123',
      'TC Cards 03',
      'Board for cards e2e (API-13)',
    );

    const { col1Id } = await createColumns(token, boardId);

    const card1 = await createCardAndWait(token, col1Id, {
      title: 'Card 1',
      description: 'Description 1',
      deadline: { startDate: '2026-03-19T09:00:00.000Z', endDate: '2026-03-20T09:00:00.000Z' },
    });

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const movedCard = boardSnapshot.body.columns
      .find((c: any) => c.id === col1Id)
      .cards.find((c: any) => c.id === card1.cardId);

    expect(movedCard).toBeTruthy();
    expect(movedCard.deadline).toBeTruthy();
    expect(movedCard.deadline.startDate).toBe('2026-03-19T09:00:00.000Z');
    expect(movedCard.deadline.endDate).toBe('2026-03-20T09:00:00.000Z');
  });

  it('API-14: POST /cards => ws card:created', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_04@example.com',
      'password123',
      'TC Cards 04',
      'Board for cards e2e (API-14)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card2 = await createCardAndWait(token, col1Id, {
      title: 'Card 2',
      description: 'Description 2',
    });

    expect(card2.cardId).toBeTruthy();
    expect(card2.wsPayload.title).toBe('Card 2');
  });

  it('API-14b: POST /cards without description => empty string', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_04b@example.com',
      'password123',
      'TC Cards 04b',
      'Board for optional description',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'Card no description' });

    expect(card.httpBody.description).toBe('');
    expect(card.wsPayload.description).toBe('');
    expect(card.httpBody.taskComplete).toBe(false);
    expect(card.wsPayload.taskComplete).toBe(false);
  });

  it('API-15: POST /cards => ws card:created (another card)', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_05@example.com',
      'password123',
      'TC Cards 05',
      'Board for cards e2e (API-15)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card3 = await createCardAndWait(token, col1Id, {
      title: 'Card 3',
      description: 'Description 3',
    });

    expect(card3.cardId).toBeTruthy();
    expect(card3.wsPayload.title).toBe('Card 3');
  });

  it('API-16: PATCH /cards/:id (invalid deadline endDate < startDate) => 400', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_06@example.com',
      'password123',
      'TC Cards 06',
      'Board for cards e2e (API-16)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, {
      title: 'Card to validate deadline',
      description: 'Description',
    });

    await request(app.getHttpServer())
      .patch(`/cards/${card.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        deadline: {
          startDate: '2026-03-21T09:00:00.000Z',
          endDate: '2026-03-20T09:00:00.000Z',
        },
      })
      .expect(400);
  });

  it('API-16b: PATCH /cards/:id (deadline: null) clears deadline', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_06b@example.com',
      'password123',
      'TC Cards 06b',
      'Board for cards e2e (API-16b)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, {
      title: 'Card to clear deadline',
      description: 'Description',
      deadline: { startDate: '2026-03-19T09:00:00.000Z', endDate: '2026-03-20T09:00:00.000Z' },
    });

    const { wsPayload, httpBody } = await updateCardAndWait(token, card.cardId, {
      deadline: null,
    });

    expect(httpBody.deadline).toBeUndefined();
    expect(wsPayload.deadline).toBeUndefined();

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const clearedCard = boardSnapshot.body.columns
      .find((c: any) => c.id === col1Id)
      .cards.find((c: any) => c.id === card.cardId);

    expect(clearedCard).toBeTruthy();
    expect(clearedCard.deadline).toBeUndefined();
  });

  it('API-17: PATCH /cards/:id => ws card:updated', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_07@example.com',
      'password123',
      'TC Cards 07',
      'Board for cards e2e (API-17)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, {
      title: 'Card for update',
      description: 'Description',
    });

    const { wsPayload, httpBody } = await updateCardAndWait(token, card.cardId, {
      title: 'Card updated',
      taskComplete: true,
    });
    expect(wsPayload.title).toBe('Card updated');
    expect(wsPayload.taskComplete).toBe(true);
    expect(httpBody.taskComplete).toBe(true);
  });

  it('API-18: PATCH /cards/:id/move within same column => ws card:moved + order in snapshot', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_08@example.com',
      'password123',
      'TC Cards 08',
      'Board for cards e2e (API-18)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card1 = await createCardAndWait(token, col1Id, { title: 'Card 1', description: 'Description 1' });
    const card2 = await createCardAndWait(token, col1Id, { title: 'Card 2', description: 'Description 2' });
    const card3 = await createCardAndWait(token, col1Id, { title: 'Card 3', description: 'Description 3' });

    const movedSnapshot = await moveCardAndWait(token, card2.cardId, { targetColumnId: col1Id, newOrder: 0 });
    const col1InSnapshot = movedSnapshot.columns.find((c: any) => c.id === col1Id);
    const ids = col1InSnapshot.cards.map((c: any) => c.id);

    expect(ids).toEqual([card2.cardId, card1.cardId, card3.cardId]);
  });

  it('API-19: POST /cards in target column => ws card:created (prepare move between)', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_09@example.com',
      'password123',
      'TC Cards 09',
      'Board for cards e2e (API-19)',
    );

    const { col2Id } = await createColumns(token, boardId);
    const targetCard = await createCardAndWait(token, col2Id, {
      title: 'Target Card in Col2',
      description: 'Target Description',
    });

    expect(targetCard.wsPayload.id).toBe(targetCard.cardId);
  });

  it('API-20: PATCH /cards/:id/move between columns => ws card:moved + order in both columns', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_10@example.com',
      'password123',
      'TC Cards 10',
      'Board for cards e2e (API-20)',
    );

    const { col1Id, col2Id } = await createColumns(token, boardId);
    const card1 = await createCardAndWait(token, col1Id, { title: 'Card 1', description: 'Description 1' });
    const card2 = await createCardAndWait(token, col1Id, { title: 'Card 2', description: 'Description 2' });
    const card3 = await createCardAndWait(token, col1Id, { title: 'Card 3', description: 'Description 3' });
    const targetCard = await createCardAndWait(token, col2Id, { title: 'Target', description: 'Target Description' });

    const movedSnapshot = await moveCardAndWait(token, card3.cardId, { targetColumnId: col2Id, newOrder: 0 });

    const col1After = movedSnapshot.columns.find((c: any) => c.id === col1Id);
    const col2After = movedSnapshot.columns.find((c: any) => c.id === col2Id);

    const col2Ids = col2After.cards.map((c: any) => c.id);
    expect(col2Ids).toEqual([card3.cardId, targetCard.cardId]);

    const col1Ids = col1After.cards.map((c: any) => c.id);
    // sourceCards були зчитані відсортованими за order, тому після видалення moved card порядок зберігається
    expect(col1Ids).toEqual([card1.cardId, card2.cardId]);
  });

  it('API-21: POST /cards/:id/comments => ws comment:added', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_11@example.com',
      'password123',
      'TC Cards 11',
      'Board for cards e2e (API-21)',
    );

    const { col2Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col2Id, { title: 'Card for comments', description: 'Description' });

    const { wsPayload } = await addCommentAndWait(token, card.cardId, 'Looks good!');
    expect(wsPayload.comments).toHaveLength(1);
    expect(wsPayload.comments[0].text).toBe('Looks good!');
    expect(wsPayload.comments[0].author).toEqual(
      expect.objectContaining({
        id: expect.any(String),
        name: 'TC Cards 11',
      }),
    );
    expect(wsPayload.comments[0].authorId).toBe(wsPayload.comments[0].author.id);
  });

  it('API-21b: POST reply with parentCommentId', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_reply@example.com',
      'password123',
      'TC Cards Reply',
      'Board for cards e2e (API-21b reply)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'Reply card', description: 'D' });
    const parent = await addCommentAndWait(token, card.cardId, 'Parent');
    const parentId = parent.httpBody.comments[0]._id as string;

    const replyRes = await request(app.getHttpServer())
      .post(`/cards/${card.cardId}/comments`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Child reply', parentCommentId: parentId })
      .expect(201);

    const reply = replyRes.body.comments.find((c: any) => c.text === 'Child reply');
    expect(reply.parentCommentId).toBe(parentId);
    expect(reply.author.name).toBe('TC Cards Reply');
  });

  it('API-22: DELETE /cards/:id/comments/:commentId => ws card:updated (comments cleared)', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_12@example.com',
      'password123',
      'TC Cards 12',
      'Board for cards e2e (API-22)',
    );

    const { col2Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col2Id, { title: 'Card for comment delete', description: 'Description' });

    const { wsPayload: addedWs, httpBody: addedHttp } = await addCommentAndWait(token, card.cardId, 'Looks good!');
    const commentId =
      (addedHttp.comments?.[0]?._id as string | undefined) ?? (addedWs.comments?.[0]?._id as string | undefined);

    expect(commentId).toBeTruthy();

    const updatedWs = await deleteCommentAndWait(token, card.cardId, commentId as string);
    expect(updatedWs.comments).toHaveLength(0);
  });

  it('API-23: DELETE /cards/:id/permanent => 204 and card gone from board snapshot', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_purge@example.com',
      'password123',
      'TC Cards Purge',
      'Board for cards e2e (API-23 purge)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'Purge me', description: 'Gone' });

    const movedP = waitForSocketEvent<any>(socket, 'card:moved');
    await request(app.getHttpServer())
      .delete(`/cards/${card.cardId}/permanent`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    await movedP;

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const col1 = boardSnapshot.body.columns.find((c: any) => c.id === col1Id);
    expect(col1.cards.find((c: any) => c.id === card.cardId)).toBeUndefined();
  });

  it('API-24: DELETE /cards/:id then /permanent on archived card => 204', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_purge_archived@example.com',
      'password123',
      'TC Cards Purge Archived',
      'Board for cards e2e (API-24 purge archived)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'Archive then purge', description: 'Gone' });

    await request(app.getHttpServer())
      .delete(`/cards/${card.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/cards/${card.cardId}/permanent`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    const stillInDb = await dbConnection.collection('cards').findOne({
      _id: new Types.ObjectId(card.cardId),
    });
    expect(stillInDb).toBeNull();
  });

  it('API-25: archive then POST /cards/:id/restore => card back at end of column + ws card:moved', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_restore@example.com',
      'password123',
      'TC Cards Restore',
      'Board for cards e2e (API-25 restore)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card1 = await createCardAndWait(token, col1Id, { title: 'Stay', description: 'A' });
    const card2 = await createCardAndWait(token, col1Id, { title: 'Archive me', description: 'B' });

    await request(app.getHttpServer())
      .delete(`/cards/${card2.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const movedP = waitForSocketEvent<any>(socket, 'card:moved');
    const restoreRes = await request(app.getHttpServer())
      .post(`/cards/${card2.cardId}/restore`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    await movedP;

    expect(restoreRes.body.isDeleted).toBe(false);
    expect(restoreRes.body.columnId).toBe(col1Id);
    expect(restoreRes.body.order).toBe(1);

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const col1 = boardSnapshot.body.columns.find((c: any) => c.id === col1Id);
    expect(col1.cards.map((c: any) => c.id)).toEqual([card1.cardId, card2.cardId]);
    expect(col1.cards[1].order).toBe(1);
  });

  it('API-26: POST /cards/:id/restore on active card => 404', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_restore_active@example.com',
      'password123',
      'TC Cards Restore Active',
      'Board for cards e2e (API-26 restore active)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'Active', description: 'A' });

    await request(app.getHttpServer())
      .post(`/cards/${card.cardId}/restore`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('API-28: PATCH /cards/:id/comments/:commentId => ws comment:updated', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_comment_edit@example.com',
      'password123',
      'TC Cards Comment Edit',
      'Board for cards e2e (API-28 comment edit)',
    );

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, { title: 'With comment', description: 'D' });
    const { httpBody } = await addCommentAndWait(token, card.cardId, 'Original');
    const commentId = httpBody.comments?.[0]?._id as string;
    expect(commentId).toBeTruthy();

    const updatedP = waitForSocketEvent<any>(socket, 'comment:updated');
    const res = await request(app.getHttpServer())
      .patch(`/cards/${card.cardId}/comments/${commentId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ text: 'Edited text' })
      .expect(200);
    const ws = await updatedP;

    expect(res.body.comments[0].text).toBe('Edited text');
    expect(ws.comments[0].text).toBe('Edited text');
  });

  it('API-29: PATCH card description/assignee/deadline/priority => GET activity + ws card:activity', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_activity@example.com',
      'password123',
      'TC Cards Activity',
      'Board for cards e2e (API-29 activity)',
    );

    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const myId = me.body.id as string;

    const { col1Id } = await createColumns(token, boardId);
    const card = await createCardAndWait(token, col1Id, {
      title: 'Activity card',
      description: 'Old description',
    });

    const activityWsP = waitForSocketEvent<any>(socket, 'card:activity');
    await request(app.getHttpServer())
      .patch(`/cards/${card.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        description: 'New description',
        assigneeId: myId,
        priority: 'high',
        taskComplete: true,
        deadline: {
          startDate: '2026-04-01T09:00:00.000Z',
          endDate: '2026-04-02T09:00:00.000Z',
        },
      })
      .expect(200);
    const activityWs = await activityWsP;
    expect(activityWs.cardId).toBe(card.cardId);
    expect(activityWs.items.length).toBeGreaterThanOrEqual(5);

    await request(app.getHttpServer())
      .patch(`/cards/${card.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Only title change' })
      .expect(200);

    const activity = await request(app.getHttpServer())
      .get(`/cards/${card.cardId}/activity`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(activity.body.cardId).toBe(card.cardId);
    const types = activity.body.items.map((i: any) => i.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'description_changed',
        'assignee_changed',
        'deadline_changed',
        'priority_changed',
        'task_complete_changed',
      ]),
    );
    expect(types).not.toContain('title_changed');

    const desc = activity.body.items.find((i: any) => i.type === 'description_changed');
    expect(desc.description.from).toBe('Old description');
    expect(desc.description.to).toBe('New description');
    expect(desc.actorId).toBe(myId);

    const priority = activity.body.items.find((i: any) => i.type === 'priority_changed');
    expect(priority.priority.from).toBe('medium');
    expect(priority.priority.to).toBe('high');

    const complete = activity.body.items.find((i: any) => i.type === 'task_complete_changed');
    expect(complete.taskComplete.from).toBe(false);
    expect(complete.taskComplete.to).toBe(true);

    const activityWs2P = waitForSocketEvent<any>(socket, 'card:activity');
    await request(app.getHttpServer())
      .patch(`/cards/${card.cardId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ assigneeId: null })
      .expect(200);
    const activityWs2 = await activityWs2P;
    expect(activityWs2.items.some((i: any) => i.type === 'assignee_changed')).toBe(true);
    const unassign = activityWs2.items.find((i: any) => i.type === 'assignee_changed');
    expect(unassign.assignee.toUserId).toBeNull();
  });

  it('API-27: final snapshot GET /boards/:id after move + comment delete => moved card comments empty', async () => {
    const { token, boardId } = await setupUserBoardAndJoin(
      'tc_cards_13@example.com',
      'password123',
      'TC Cards 13',
      'Board for cards e2e (API-23)',
    );

    const { col1Id, col2Id } = await createColumns(token, boardId);
    const card1 = await createCardAndWait(token, col1Id, { title: 'Card 1', description: 'Description 1' });
    const card2 = await createCardAndWait(token, col1Id, { title: 'Card 2', description: 'Description 2' });
    const card3 = await createCardAndWait(token, col1Id, { title: 'Card 3', description: 'Description 3' });
    await createCardAndWait(token, col2Id, { title: 'Target', description: 'Target Description' });

    // Move card3 to col2 first
    await moveCardAndWait(token, card3.cardId, { targetColumnId: col2Id, newOrder: 0 });

    // Add comment then delete it
    const { wsPayload: addedWs, httpBody: addedHttp } = await addCommentAndWait(token, card3.cardId, 'Looks good!');
    const commentId =
      (addedHttp.comments?.[0]?._id as string | undefined) ?? (addedWs.comments?.[0]?._id as string | undefined);

    expect(commentId).toBeTruthy();
    await deleteCommentAndWait(token, card3.cardId, commentId as string);

    const boardSnapshot = await request(app.getHttpServer())
      .get(`/boards/${boardId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const movedCardInSnapshot = boardSnapshot.body.columns
      .find((c: any) => c.id === col2Id)
      .cards.find((c: any) => c.id === card3.cardId);

    expect(movedCardInSnapshot.comments).toHaveLength(0);
  });
});

