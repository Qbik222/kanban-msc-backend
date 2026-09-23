import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupE2EHttpApp } from './setup-e2e-app';

jest.setTimeout(30000);

/** Minimal 1x1 PNG */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function registerAndLogin(
  app: INestApplication,
  email: string,
  password: string,
  name: string,
): Promise<string> {
  await request(app.getHttpServer())
    .post('/auth/register')
    .send({ email, password, name })
    .expect(201);

  const login = await request(app.getHttpServer())
    .post('/auth/login')
    .send({ email, password })
    .expect(200);

  return login.body.accessToken as string;
}

describe('Users profile E2E', () => {
  let app: INestApplication;
  let dbConnection: Connection;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    setupE2EHttpApp(app);
    await app.init();
    dbConnection = app.get<Connection>(getConnectionToken());
  });

  beforeEach(async () => {
    if (dbConnection?.readyState === 1) {
      await dbConnection.collection('refreshsessions').deleteMany({});
      await dbConnection.collection('users').deleteMany({});
    }
  });

  afterAll(async () => {
    if (dbConnection && dbConnection.readyState !== 0) {
      await dbConnection.dropDatabase();
      await dbConnection.close();
    }
    await app.close();
  });

  it('GET /users/me includes preferences, notifications, notificationsEnabled', async () => {
    const token = await registerAndLogin(app, 'profile_get@example.com', 'password123', 'Get User');

    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(me.body.name).toBe('Get User');
    expect(me.body.email).toBe('profile_get@example.com');
    expect(me.body.preferences).toEqual({
      theme: 'dark',
      dateFormat: 'short_month_day',
      weekStartsOn: 'monday',
    });
    expect(me.body.notifications).toEqual({
      assignedToCard: false,
      followedCardMoved: false,
    });
    expect(me.body.notificationsEnabled).toBe(false);
  });

  it('PATCH /users/me name => 200 updated', async () => {
    const token = await registerAndLogin(app, 'profile_name@example.com', 'password123', 'Old Name');

    const updated = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'New Name' })
      .expect(200);

    expect(updated.body.name).toBe('New Name');
  });

  it('PATCH preferences.theme light => 400', async () => {
    const token = await registerAndLogin(app, 'profile_theme@example.com', 'password123', 'Theme User');

    const res = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferences: { theme: 'light' } })
      .expect(400);

    expect(String(res.body.message)).toMatch(/Light theme is not available/i);
  });

  it('PATCH notifications while notificationsEnabled false => 400', async () => {
    const token = await registerAndLogin(app, 'profile_notif@example.com', 'password123', 'Notif User');

    const res = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ notifications: { assignedToCard: true } })
      .expect(400);

    expect(String(res.body.message)).toMatch(/Notifications are not available yet/i);
  });

  it('POST /users/me/avatar => 201 and avatarUrl set', async () => {
    const token = await registerAndLogin(app, 'profile_avatar@example.com', 'password123', 'Avatar User');

    const res = await request(app.getHttpServer())
      .post('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', TINY_PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(201);

    expect(res.body.avatarUrl).toMatch(/^\/uploads\/avatars\/.+\.png$/);

    const me = await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body.avatarUrl).toBe(res.body.avatarUrl);
  });

  it('PATCH avatarUrl null clears avatar', async () => {
    const token = await registerAndLogin(app, 'profile_clear@example.com', 'password123', 'Clear User');

    await request(app.getHttpServer())
      .post('/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', TINY_PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(201);

    const cleared = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ avatarUrl: null })
      .expect(200);

    expect(cleared.body.avatarUrl).toBeNull();
  });
});
