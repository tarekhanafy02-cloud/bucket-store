import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  nameLower: text("name_lower").notNull().unique(),
  passHash: text("pass_hash"),
  isAdmin: integer("is_admin").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const items = sqliteTable("items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  price: text("price").notNull(),
  description: text("description").notNull().default(""),
  image: text("image"),
  createdAt: text("created_at").notNull(),
});

export const wants = sqliteTable("wants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  itemId: integer("item_id").notNull(),
  createdAt: text("created_at").notNull(),
  seen: integer("seen").notNull().default(0),
});

export type User = typeof users.$inferSelect;
export type Item = typeof items.$inferSelect;
export type Want = typeof wants.$inferSelect;
