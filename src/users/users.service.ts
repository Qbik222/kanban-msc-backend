import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as fs from 'fs';
import * as path from 'path';
import { User } from './user.schema';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserResponseDto } from './dto/user-response.dto';

const AVATARS_DIR = path.join(process.cwd(), 'uploads', 'avatars');
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<User>,
  ) {}

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  toUserResponse(user: User): UserResponseDto {
    const prefs = user.preferences as any;
    const notif = user.notifications as any;
    return {
      id: String(user.id ?? user._id),
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl ?? null,
      preferences: {
        theme: prefs?.theme === 'light' ? 'light' : 'dark',
        dateFormat: 'short_month_day',
        weekStartsOn: 'monday',
      },
      notifications: {
        assignedToCard: Boolean(notif?.assignedToCard),
        followedCardMoved: Boolean(notif?.followedCardMoved),
      },
      notificationsEnabled: Boolean(user.notificationsEnabled),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async createUser(dto: CreateUserDto): Promise<User> {
    const existing = await this.userModel.findOne({ email: dto.email.toLowerCase() }).exec();
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    const hashedPassword = await bcrypt.hash(dto.password, 10);
    const createdUser = new this.userModel({
      ...dto,
      email: dto.email.toLowerCase(),
      password: hashedPassword,
      preferences: {
        theme: 'dark',
        dateFormat: 'short_month_day',
        weekStartsOn: 'monday',
      },
      notifications: {
        assignedToCard: false,
        followedCardMoved: false,
      },
      notificationsEnabled: false,
    });

    return createdUser.save();
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userModel.findOne({ email: email.toLowerCase() }).exec();
  }

  async findById(id: string): Promise<User> {
    const user = await this.userModel.findById(id).exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async updateMe(userId: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    const user = await this.findById(userId);

    if (dto.notifications !== undefined && !user.notificationsEnabled) {
      throw new BadRequestException('Notifications are not available yet');
    }

    if (dto.preferences?.theme === 'light') {
      throw new BadRequestException('Light theme is not available');
    }

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};

    if (dto.name !== undefined) {
      $set.name = dto.name.trim();
    }

    if (dto.avatarUrl === null) {
      $unset.avatarUrl = 1;
    } else if (dto.avatarUrl !== undefined) {
      $set.avatarUrl = dto.avatarUrl;
    }

    if (dto.preferences) {
      $set.preferences = {
        theme: dto.preferences.theme ?? user.preferences?.theme ?? 'dark',
        dateFormat: dto.preferences.dateFormat ?? user.preferences?.dateFormat ?? 'short_month_day',
        weekStartsOn: dto.preferences.weekStartsOn ?? user.preferences?.weekStartsOn ?? 'monday',
      };
    }

    if (dto.notifications) {
      $set.notifications = {
        assignedToCard:
          dto.notifications.assignedToCard ?? user.notifications?.assignedToCard ?? false,
        followedCardMoved:
          dto.notifications.followedCardMoved ?? user.notifications?.followedCardMoved ?? false,
      };
    }

    const update: Record<string, unknown> = {};
    if (Object.keys($set).length > 0) update.$set = $set;
    if (Object.keys($unset).length > 0) update.$unset = $unset;

    if (Object.keys(update).length === 0) {
      return this.toUserResponse(user);
    }

    const updated = await this.userModel
      .findByIdAndUpdate(userId, update, { new: true })
      .exec();
    if (!updated) throw new NotFoundException('User not found');
    return this.toUserResponse(updated);
  }

  async updateAvatarFromUpload(
    userId: string,
    file?: Express.Multer.File,
  ): Promise<UserResponseDto> {
    if (!file) {
      throw new BadRequestException('File is required');
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw new BadRequestException('File too large (max 2MB)');
    }
    const ext = ALLOWED_AVATAR_MIME[file.mimetype];
    if (!ext) {
      throw new BadRequestException('Only jpeg, png, and webp images are allowed');
    }

    fs.mkdirSync(AVATARS_DIR, { recursive: true });

    // Remove previous avatar files for this user (any extension)
    for (const existing of fs.readdirSync(AVATARS_DIR)) {
      if (existing.startsWith(`${userId}.`)) {
        fs.unlinkSync(path.join(AVATARS_DIR, existing));
      }
    }

    const filename = `${userId}${ext}`;
    const dest = path.join(AVATARS_DIR, filename);
    fs.writeFileSync(dest, file.buffer);

    const user = await this.findById(userId);
    user.avatarUrl = `/uploads/avatars/${filename}`;
    await user.save();
    return this.toUserResponse(user);
  }

  async findPublicProfilesByIds(
    ids: string[],
  ): Promise<Map<string, { id: string; name: string; avatarUrl?: string }>> {
    const unique = [...new Set(ids.filter(Boolean))];
    const map = new Map<string, { id: string; name: string; avatarUrl?: string }>();
    if (unique.length === 0) return map;

    const objectIds = unique
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));

    if (objectIds.length === 0) return map;

    const users = await this.userModel
      .find({ _id: { $in: objectIds } })
      .select({ name: 1, avatarUrl: 1 })
      .exec();

    for (const u of users) {
      const id = String(u._id);
      map.set(id, {
        id,
        name: String(u.name ?? 'Unknown'),
        avatarUrl: u.avatarUrl ? String(u.avatarUrl) : undefined,
      });
    }
    return map;
  }

  async searchByEmailContains(
    query: string,
    limit = 10,
  ): Promise<Array<{ id: string; email: string; name: string }>> {
    const escaped = this.escapeRegExp(query);

    const users = await this.userModel
      .find({
        email: { $regex: escaped, $options: 'i' },
      })
      .limit(limit)
      .select({ email: 1, name: 1 })
      .exec();

    return users.map((u: User) => ({
      id: String(u._id),
      email: String(u.email),
      name: String(u.name),
    }));
  }
}
