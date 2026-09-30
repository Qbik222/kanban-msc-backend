import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ _id: false })
export class AiAuditIntent {
  @Prop({ required: true })
  type!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  payload!: Record<string, unknown>;
}

export const AiAuditIntentSchema = SchemaFactory.createForClass(AiAuditIntent);

@Schema({ _id: false })
export class AiAuditAction {
  @Prop({ required: true })
  type!: string;

  @Prop({ required: true, enum: ['executed', 'rejected', 'skipped'] })
  status!: 'executed' | 'rejected' | 'skipped';

  @Prop()
  reason?: string;

  @Prop()
  entityId?: string;
}

export const AiAuditActionSchema = SchemaFactory.createForClass(AiAuditAction);

@Schema({ _id: false })
export class AiAuditContextSummary {
  @Prop({ required: true })
  columnCount!: number;

  @Prop({ required: true })
  cardCount!: number;

  @Prop({ required: true })
  includedCardCount!: number;

  @Prop({ required: true, enum: ['full', 'ranked', 'fallback'] })
  retrievalMode!: 'full' | 'ranked' | 'fallback';

  @Prop()
  focusedCardId?: string;
}

export const AiAuditContextSummarySchema = SchemaFactory.createForClass(AiAuditContextSummary);

@Schema({
  timestamps: true,
  collection: 'ai_audit_logs',
})
export class AiAuditLog {
  _id!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Board', required: true })
  boardId!: Types.ObjectId;

  @Prop({ required: true })
  message!: string;

  @Prop({ required: true })
  reply!: string;

  @Prop()
  model?: string;

  @Prop({ enum: ['gemini', 'groq'] })
  provider?: 'gemini' | 'groq';

  @Prop({ type: [AiAuditIntentSchema], default: [] })
  intents!: AiAuditIntent[];

  @Prop({ type: [AiAuditActionSchema], default: [] })
  executedActions!: AiAuditAction[];

  @Prop({ type: AiAuditContextSummarySchema, required: true })
  contextSummary!: AiAuditContextSummary;

  createdAt?: Date;

  updatedAt?: Date;
}

export const AiAuditLogSchema = SchemaFactory.createForClass(AiAuditLog);

AiAuditLogSchema.index({ boardId: 1, createdAt: -1 });
