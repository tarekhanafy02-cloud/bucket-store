import { users, items, wants } from "@shared/schema";
import type { User, Item, Want } from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { and, eq, sql, count } from "drizzle-orm";

const dbFile = resolve(process.env.DATABASE_FILE ?? "data.db");
mkdirSync(dirname(dbFile), { recursive: true });
const sqlite = new Database(dbFile);
sqlite.pragma("journal_mode = WAL");

// Create the tables on first run so a fresh host works with no migration step.
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    name text NOT NULL,
    name_lower text NOT NULL,
    pass_hash text,
    is_admin integer DEFAULT 0 NOT NULL,
    created_at text NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS users_name_lower_unique ON users (name_lower);

  CREATE TABLE IF NOT EXISTS items (
    id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    name text NOT NULL,
    price text NOT NULL,
    description text DEFAULT '' NOT NULL,
    image text,
    created_at text NOT NULL
  );

  CREATE TABLE IF NOT EXISTS wants (
    id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
    user_id integer NOT NULL,
    item_id integer NOT NULL,
    created_at text NOT NULL,
    seen integer DEFAULT 0 NOT NULL
  );
  CREATE INDEX IF NOT EXISTS wants_user_item_idx ON wants (user_id, item_id);
`);

export const db = drizzle(sqlite);

export interface WantFeedRow {
  id: number;
  userName: string;
  itemName: string;
  createdAt: string;
  seen: number;
}

export interface IStorage {
  getUser(id: number): Promise<User | undefined>;
  getUserByNameLower(nameLower: string): Promise<User | undefined>;
  listUsers(): Promise<User[]>;
  renameUser(id: number, name: string, nameLower: string): Promise<User | undefined>;
  createUser(data: {
    name: string;
    nameLower: string;
    passHash: string | null;
    isAdmin: boolean;
  }): Promise<User>;
  listItems(): Promise<Item[]>;
  createItem(data: {
    name: string;
    price: string;
    description: string;
    image: string | null;
  }): Promise<Item>;
  countWantsByItem(): Promise<Record<number, number>>;
  getWantsForUser(userId: number): Promise<Want[]>;
  getWant(userId: number, itemId: number): Promise<Want | undefined>;
  createWant(userId: number, itemId: number): Promise<Want>;
  deleteWant(id: number): Promise<void>;
  listWantFeed(): Promise<WantFeedRow[]>;
  countUnseenWants(): Promise<number>;
  markWantsSeen(): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: number): Promise<User | undefined> {
    return db.select().from(users).where(eq(users.id, id)).get();
  }

  async getUserByNameLower(nameLower: string): Promise<User | undefined> {
    return db
      .select()
      .from(users)
      .where(eq(users.nameLower, nameLower))
      .get();
  }

  async createUser(data: {
    name: string;
    nameLower: string;
    passHash: string | null;
    isAdmin: boolean;
  }): Promise<User> {
    return db
      .insert(users)
      .values({
        name: data.name,
        nameLower: data.nameLower,
        passHash: data.passHash,
        isAdmin: data.isAdmin ? 1 : 0,
        createdAt: new Date().toISOString(),
      })
      .returning()
      .get();
  }

  async listUsers(): Promise<User[]> {
    return db.select().from(users).orderBy(users.id).all();
  }

  async renameUser(
    id: number,
    name: string,
    nameLower: string,
  ): Promise<User | undefined> {
    return db
      .update(users)
      .set({ name, nameLower })
      .where(eq(users.id, id))
      .returning()
      .get();
  }

  async listItems(): Promise<Item[]> {
    return db.select().from(items).orderBy(items.id).all();
  }

  async createItem(data: {
    name: string;
    price: string;
    description: string;
    image: string | null;
  }): Promise<Item> {
    return db
      .insert(items)
      .values({ ...data, createdAt: new Date().toISOString() })
      .returning()
      .get();
  }

  async countWantsByItem(): Promise<Record<number, number>> {
    const rows = db
      .select({ itemId: wants.itemId, total: count() })
      .from(wants)
      .groupBy(wants.itemId)
      .all();
    const map: Record<number, number> = {};
    for (const row of rows) map[row.itemId] = Number(row.total);
    return map;
  }

  async getWantsForUser(userId: number): Promise<Want[]> {
    return db.select().from(wants).where(eq(wants.userId, userId)).all();
  }

  async getWant(userId: number, itemId: number): Promise<Want | undefined> {
    return db
      .select()
      .from(wants)
      .where(and(eq(wants.userId, userId), eq(wants.itemId, itemId)))
      .get();
  }

  async createWant(userId: number, itemId: number): Promise<Want> {
    return db
      .insert(wants)
      .values({
        userId,
        itemId,
        createdAt: new Date().toISOString(),
        seen: 0,
      })
      .returning()
      .get();
  }

  async deleteWant(id: number): Promise<void> {
    db.delete(wants).where(eq(wants.id, id)).run();
  }

  async listWantFeed(): Promise<WantFeedRow[]> {
    return db
      .select({
        id: wants.id,
        userName: users.name,
        itemName: items.name,
        createdAt: wants.createdAt,
        seen: wants.seen,
      })
      .from(wants)
      .innerJoin(users, eq(wants.userId, users.id))
      .innerJoin(items, eq(wants.itemId, items.id))
      .orderBy(sql`${wants.id} desc`)
      .all();
  }

  async countUnseenWants(): Promise<number> {
    const row = db
      .select({ total: count() })
      .from(wants)
      .where(eq(wants.seen, 0))
      .get();
    return Number(row?.total ?? 0);
  }

  async markWantsSeen(): Promise<void> {
    db.update(wants).set({ seen: 1 }).where(eq(wants.seen, 0)).run();
  }

}

export const storage = new DatabaseStorage();
