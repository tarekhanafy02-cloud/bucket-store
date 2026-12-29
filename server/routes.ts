import type { Express, Request, Response } from "express";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { createHash } from "node:crypto";
import { z } from "zod";
import { storage } from "./storage";

const ADMIN_NAME = "tarekbird";

function hashPass(nameLower: string, pass: string): string {
  return createHash("sha256").update(`${nameLower}::${pass}`).digest("hex");
}

function publicUser(user: { id: number; name: string; isAdmin: number }) {
  return { id: user.id, name: user.name, isAdmin: user.isAdmin === 1 };
}

async function requireUser(req: Request) {
  const raw = req.header("x-user-id");
  const id = Number(raw);
  if (!raw || !Number.isFinite(id)) return null;
  const user = await storage.getUser(id);
  return user ?? null;
}

const nameSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters.")
  .max(24, "Keep your name under 24 characters.")
  .regex(
    /^[^\u0000-\u001F<>]{2,24}$/,
    "Use letters, numbers and normal punctuation only.",
  );

const sessionSchema = z.object({
  name: nameSchema,
  passcode: z.string().max(64).optional(),
});

const itemSchema = z.object({
  name: z.string().trim().min(2, "Give the item a name.").max(48),
  price: z.string().trim().max(16).optional(),
  description: z.string().trim().max(160).optional(),
  image: z.string().max(1_600_000).nullish(),
});

const renameSchema = z.object({
  name: nameSchema,
});

const IMAGE_DATA_URL = new RegExp("^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$");

export async function registerRoutes(
  httpServer: Server,
  app: Express,
): Promise<Server> {
  app.post("/api/session", async (req: Request, res: Response) => {
    try {
      const parsed = sessionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message ?? "That name won't work.",
        });
        return;
      }
      const name = parsed.data.name.replace(/\s+/g, " ");
      const nameLower = name.toLowerCase();
      const isAdminName = nameLower === ADMIN_NAME;
      const passcode = parsed.data.passcode?.trim() ?? "";
      const existing = await storage.getUserByNameLower(nameLower);

      if (existing) {
        const existingIsAdmin = existing.isAdmin === 1;
        if (existingIsAdmin) {
          if (!passcode) {
            res.status(401).json({
              message: "This name is protected. Enter the owner passcode.",
              needsPasscode: true,
              isAdminName: true,
            });
            return;
          }
          if (existing.passHash !== hashPass(nameLower, passcode)) {
            res.status(401).json({
              message: "That passcode is wrong.",
              needsPasscode: true,
              isAdminName: true,
            });
            return;
          }
        }
        res.json({ user: publicUser(existing), isNew: false });
        return;
      }

      if (isAdminName) {
        if (passcode.length < 4) {
          res.status(400).json({
            message: "Choose a passcode of at least 4 characters to claim the shop owner name.",
            needsNewPasscode: true,
            isAdminName: true,
          });
          return;
        }
        const created = await storage.createUser({
          name,
          nameLower,
          passHash: hashPass(nameLower, passcode),
          isAdmin: true,
        });
        res.status(201).json({ user: publicUser(created), isNew: true });
        return;
      }

      const created = await storage.createUser({
        name,
        nameLower,
        passHash: null,
        isAdmin: false,
      });
      res.status(201).json({ user: publicUser(created), isNew: true });
    } catch (error) {
      console.error("POST /api/session failed", error);
      res.status(500).json({ message: "Something went wrong. Try again." });
    }
  });

  app.get("/api/users", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user || user.isAdmin !== 1) {
        res.status(403).json({ message: "Owner view only." });
        return;
      }
      const everyone = await storage.listUsers();
      res.json({
        users: everyone.map((person) => ({
          id: person.id,
          name: person.name,
          isAdmin: person.isAdmin === 1,
          createdAt: person.createdAt,
        })),
      });
    } catch (error) {
      console.error("GET /api/users failed", error);
      res.status(500).json({ message: "Could not load the people list." });
    }
  });

  app.patch("/api/users/:id/name", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user || user.isAdmin !== 1) {
        res.status(403).json({ message: "Only the shop owner can change names." });
        return;
      }
      const targetId = Number(req.params.id);
      if (!Number.isFinite(targetId)) {
        res.status(400).json({ message: "Unknown person." });
        return;
      }
      const parsed = renameSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message ?? "That name won't work.",
        });
        return;
      }
      const target = await storage.getUser(targetId);
      if (!target) {
        res.status(404).json({ message: "That person isn't here anymore." });
        return;
      }
      if (target.isAdmin === 1) {
        res.status(400).json({
          message: "The shop owner's own name can't be changed.",
        });
        return;
      }
      const name = parsed.data.name.replace(/\s+/g, " ");
      const nameLower = name.toLowerCase();
      if (nameLower === ADMIN_NAME) {
        res.status(400).json({ message: "That name belongs to the shop owner." });
        return;
      }
      const clash = await storage.getUserByNameLower(nameLower);
      if (clash && clash.id !== target.id) {
        res.status(409).json({ message: "Someone already uses that name." });
        return;
      }
      const updated = await storage.renameUser(target.id, name, nameLower);
      if (!updated) {
        res.status(404).json({ message: "That person isn't here anymore." });
        return;
      }
      res.json({ user: { id: updated.id, name: updated.name } });
    } catch (error) {
      console.error("PATCH /api/users/:id/name failed", error);
      res.status(500).json({ message: "Could not change that name." });
    }
  });

  app.get("/api/items", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      const [allItems, wantCounts] = await Promise.all([
        storage.listItems(),
        storage.countWantsByItem(),
      ]);
      const mine = user ? await storage.getWantsForUser(user.id) : [];
      const wantedIds = new Set(mine.map((w) => w.itemId));
      res.json(
        allItems.map((item) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          description: item.description,
          image: item.image ?? null,
          wantCount: wantCounts[item.id] ?? 0,
          wanted: wantedIds.has(item.id),
        })),
      );
    } catch (error) {
      console.error("GET /api/items failed", error);
      res.status(500).json({ message: "Could not load the shop." });
    }
  });

  app.post("/api/items", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user || user.isAdmin !== 1) {
        res.status(403).json({ message: "Only the shop owner can add items." });
        return;
      }
      const parsed = itemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          message: parsed.error.issues[0]?.message ?? "Check the item details.",
        });
        return;
      }
      const price = parsed.data.price?.trim() || "Free";
      const rawImage = parsed.data.image?.trim() ?? "";
      if (rawImage && !IMAGE_DATA_URL.test(rawImage)) {
        res.status(400).json({
          message: "That image format won't load. Try a JPG or PNG.",
        });
        return;
      }
      const created = await storage.createItem({
        name: parsed.data.name.trim(),
        price: price.startsWith("$") ? price : price === "Free" ? price : `$${price}`,
        description: parsed.data.description?.trim() ?? "",
        image: rawImage || null,
      });
      res.status(201).json({
        id: created.id,
        name: created.name,
        price: created.price,
        description: created.description,
        image: created.image ?? null,
        wantCount: 0,
        wanted: false,
      });
    } catch (error) {
      console.error("POST /api/items failed", error);
      res.status(500).json({ message: "Could not add that item." });
    }
  });

  app.post("/api/items/:id/want", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user) {
        res.status(401).json({ message: "Sign in with your name first." });
        return;
      }
      const itemId = Number(req.params.id);
      if (!Number.isFinite(itemId)) {
        res.status(400).json({ message: "Unknown item." });
        return;
      }
      const allItems = await storage.listItems();
      if (!allItems.some((item) => item.id === itemId)) {
        res.status(404).json({ message: "That item left the shelf." });
        return;
      }
      const existing = await storage.getWant(user.id, itemId);
      if (existing) {
        await storage.deleteWant(existing.id);
      } else {
        await storage.createWant(user.id, itemId);
      }
      const counts = await storage.countWantsByItem();
      res.json({
        wanted: !existing,
        wantCount: counts[itemId] ?? 0,
      });
    } catch (error) {
      console.error("POST /api/items/:id/want failed", error);
      res.status(500).json({ message: "Could not save that want." });
    }
  });

  app.get("/api/wants", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user || user.isAdmin !== 1) {
        res.status(403).json({ message: "Owner view only." });
        return;
      }
      const [feed, unseen] = await Promise.all([
        storage.listWantFeed(),
        storage.countUnseenWants(),
      ]);
      res.json({ wants: feed, unseen });
    } catch (error) {
      console.error("GET /api/wants failed", error);
      res.status(500).json({ message: "Could not load notifications." });
    }
  });

  app.post("/api/wants/seen", async (req: Request, res: Response) => {
    try {
      const user = await requireUser(req);
      if (!user || user.isAdmin !== 1) {
        res.status(403).json({ message: "Owner view only." });
        return;
      }
      await storage.markWantsSeen();
      res.json({ ok: true });
    } catch (error) {
      console.error("POST /api/wants/seen failed", error);
      res.status(500).json({ message: "Could not update notifications." });
    }
  });

  return httpServer;
}
