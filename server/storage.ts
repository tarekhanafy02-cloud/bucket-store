import { users, items, wants } from "@shared/schema";
import type { User, Item, Want } from "@shared/schema";
import { drizzle } from "drizzle-orm/better-sqlite3";
import Database from "better-sqlite3";
import { and, eq, sql, count } from "drizzle-orm";

const sqlite = new Database("data.db");
sqlite.pragma("journal_mode = WAL");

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

const SEED_ITEMS = [
  {
    name: "Galvanized Pail",
    price: "$24",
    description: "Heavy steel, rolled rim. Holds water, tools, or feelings.",
  },
  {
    name: "Beach Bucket",
    price: "$9",
    description: "Sun-faded plastic with a flimsy handle. Sand not included.",
  },
  {
    name: "Mop Bucket",
    price: "$31",
    description: "Squeaky wringer, industrial yellow. The classic floor partner.",
  },
  {
    name: "Bucket Hat",
    price: "$18",
    description: "Soft cotton, wide brim, extremely 1996. One size fits most.",
  },
  {
    name: "Ice Bucket",
    price: "$27",
    description: "Double-walled and shiny. For parties you're not invited to.",
  },
  {
    name: "Paint Bucket",
    price: "$12",
    description: "Half full of primer. Lid sealed with a screwdriver and hope.",
  },
];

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

  async listItems(): Promise<Item[]> {
    return db.select().from(items).orderBy(items.id).all();
  }

  async createItem(data: {
    name: string;
    price: string;
    description: string;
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

  async seedIfEmpty(): Promise<void> {
    const existing = db.select({ id: items.id }).from(items).limit(1).all();
    if (existing.length > 0) return;
    for (const item of SEED_ITEMS) {
      db.insert(items)
        .values({ ...item, createdAt: new Date().toISOString() })
        .run();
    }
  }
}

export const storage = new DatabaseStorage();
