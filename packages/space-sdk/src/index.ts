import { z } from "zod";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";

export { z };

export interface BlobPutOptions {
  contentType?: string;
}

export interface BlobStore {
  put(key: string, data: Uint8Array, options?: BlobPutOptions): Promise<void>;
  getUrl(key: string): Promise<string>;
  delete(key: string): Promise<void>;
}

export interface Ctx {
  db<TSchema extends Record<string, unknown> = Record<string, never>>(): BunSQLiteDatabase<TSchema>;
  blobs: BlobStore;
}

export interface ActionDefinition<
  TReq extends z.ZodType = z.ZodType,
  TRes extends z.ZodType = z.ZodType,
> {
  description?: string;
  request: TReq;
  response: TRes;
  handler: (
    ctx: Ctx,
    args: z.output<TReq>,
  ) => Promise<z.input<TRes>> | z.input<TRes>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDefinition<any, any>>;

export function defineAction<TReq extends z.ZodType, TRes extends z.ZodType>(
  def: ActionDefinition<TReq, TRes>,
): ActionDefinition<TReq, TRes> {
  return def;
}
