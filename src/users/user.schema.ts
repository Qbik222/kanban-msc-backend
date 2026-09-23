import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema({
  timestamps: true,
})
export class User extends Document {
  @Prop({
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    index: true,
  })
  email!: string;

  @Prop({ required: true })
  password!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop()
  avatarUrl?: string;

  @Prop({
    type: {
      theme: { type: String, enum: ['dark', 'light'], default: 'dark' },
      dateFormat: { type: String, enum: ['short_month_day'], default: 'short_month_day' },
      weekStartsOn: { type: String, enum: ['monday'], default: 'monday' },
    },
    _id: false,
    default: () => ({
      theme: 'dark',
      dateFormat: 'short_month_day',
      weekStartsOn: 'monday',
    }),
  })
  preferences!: {
    theme: 'dark' | 'light';
    dateFormat: 'short_month_day';
    weekStartsOn: 'monday';
  };

  @Prop({
    type: {
      assignedToCard: { type: Boolean, default: false },
      followedCardMoved: { type: Boolean, default: false },
    },
    _id: false,
    default: () => ({
      assignedToCard: false,
      followedCardMoved: false,
    }),
  })
  notifications!: {
    assignedToCard: boolean;
    followedCardMoved: boolean;
  };

  @Prop({ type: Boolean, default: false })
  notificationsEnabled!: boolean;

  createdAt?: Date;

  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

UserSchema.set('toJSON', {
  transform: (_doc, ret) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { password, __v, ...rest } = ret;
    return rest;
  },
});
