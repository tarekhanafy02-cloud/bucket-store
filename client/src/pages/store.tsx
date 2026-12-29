import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Check, ImagePlus, Pencil, Plus, Users, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { api, ApiError } from "@/lib/api";

type Me = { id: number; name: string; isAdmin: boolean };
type ItemRow = {
  id: number;
  name: string;
  price: string;
  description: string;
  image: string | null;
  wantCount: number;
  wanted: boolean;
};
type WantRow = {
  id: number;
  userName: string;
  itemName: string;
  createdAt: string;
  seen: number;
};
type Toast = { id: number; text: string };
type PersonRow = { id: number; name: string; isAdmin: boolean; createdAt: string };

const ADMIN_NAME = "tarekbird";

function BucketMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15.5 12.5c0-5.2 3.8-8 8.5-8s8.5 2.8 8.5 8" />
      <ellipse cx="24" cy="13.5" rx="14.5" ry="4.2" />
      <path d="M10.2 15.4 13.6 41a3.4 3.4 0 0 0 3.4 3h14a3.4 3.4 0 0 0 3.4-3l3.4-25.6" />
      <path d="M16.5 24.5h15" opacity="0.35" />
    </svg>
  );
}

const ART_TINTS = [
  { bg: "hsl(20 30% 18%)", fg: "hsl(22 74% 62%)" },
  { bg: "hsl(38 26% 18%)", fg: "hsl(38 68% 60%)" },
  { bg: "hsl(6 26% 18%)", fg: "hsl(8 62% 64%)" },
  { bg: "hsl(46 22% 18%)", fg: "hsl(46 62% 62%)" },
  { bg: "hsl(28 24% 18%)", fg: "hsl(26 58% 60%)" },
  { bg: "hsl(14 26% 18%)", fg: "hsl(16 60% 63%)" },
];

const MAX_IMAGE_CHARS = 1_500_000;

function fileToCompressedDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("That file isn't an image."));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxSide = 900;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(objectUrl);
      if (!ctx) {
        reject(new Error("Could not read that image."));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read that image."));
    };
    img.src = objectUrl;
  });
}

function readResumeName(): string | null {
  const hash = window.location.hash.replace(/^#\/?/, "");
  const match = /(?:^|&)u=([^&]+)/.exec(hash);
  if (!match) return null;
  try {
    const value = decodeURIComponent(match[1]).trim();
    return value.length > 1 ? value : null;
  } catch {
    return null;
  }
}

function writeResumeName(name: string | null) {
  if (name) {
    window.location.hash = `#u=${encodeURIComponent(name)}`;
  } else {
    window.location.hash = "#/";
  }
}

export default function StorePage() {
  const queryClient = useQueryClient();
  const [me, setMe] = useState<Me | null>(null);
  const [restoring, setRestoring] = useState<boolean>(() => Boolean(readResumeName()));
  const [resumeName, setResumeName] = useState<string | null>(() => readResumeName());
  const [notice, setNotice] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const name = readResumeName();
    if (!name) {
      setRestoring(false);
      return;
    }
    let cancelled = false;
    api<{ user: Me }>("/api/session", { method: "POST", body: { name } })
      .then((data) => {
        if (cancelled) return;
        setMe(data.user);
        writeResumeName(data.user.name);
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.needsPasscode) {
          setResumeName(name);
          setNotice("Enter your owner passcode to open the shop.");
        }
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const itemsQuery = useQuery<ItemRow[]>({
    queryKey: ["/api/items", me?.id ?? 0],
    queryFn: () => api<ItemRow[]>("/api/items", { userId: me?.id }),
    enabled: Boolean(me),
    refetchInterval: 8000,
  });

  const wantsQuery = useQuery<{ wants: WantRow[]; unseen: number }>({
    queryKey: ["/api/wants", me?.id ?? 0],
    queryFn: () => api<{ wants: WantRow[]; unseen: number }>("/api/wants", { userId: me?.id }),
    enabled: Boolean(me?.isAdmin),
    refetchInterval: 4000,
  });

  const lastWantId = useRef<number | null>(null);
  useEffect(() => {
    const list = wantsQuery.data?.wants;
    if (!list) return;
    const maxId = list.reduce((max, want) => Math.max(max, want.id), 0);
    if (lastWantId.current === null) {
      lastWantId.current = maxId;
      return;
    }
    const fresh = list.filter(
      (want) => want.id > (lastWantId.current ?? 0) && want.seen === 0,
    );
    lastWantId.current = maxId;
    if (fresh.length > 0) {
      setToasts((current) =>
        [
          ...fresh.map((want) => ({
            id: want.id,
            text: `${want.userName} wants ${want.itemName}`,
          })),
          ...current,
        ].slice(0, 3),
      );
    }
  }, [wantsQuery.data]);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = window.setTimeout(() => {
      setToasts((current) => current.slice(0, current.length - 1));
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [toasts]);

  const wantMutation = useMutation({
    mutationFn: (itemId: number) =>
      api<{ wanted: boolean; wantCount: number }>(`/api/items/${itemId}/want`, {
        method: "POST",
        userId: me?.id,
      }),
    onSuccess: (data, itemId) => {
      queryClient.setQueryData<ItemRow[]>(
        ["/api/items", me?.id ?? 0],
        (old) =>
          old?.map((item) =>
            item.id === itemId
              ? { ...item, wanted: data.wanted, wantCount: data.wantCount }
              : item,
          ),
      );
    },
  });

  const seenMutation = useMutation({
    mutationFn: () =>
      api<{ ok: boolean }>("/api/wants/seen", {
        method: "POST",
        userId: me?.id,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/wants"] }),
  });

  function signOut() {
    queryClient.removeQueries({ queryKey: ["/api/items"] });
    queryClient.removeQueries({ queryKey: ["/api/wants"] });
    setMe(null);
    setNotice(null);
    setResumeName(null);
    setToasts([]);
    lastWantId.current = null;
    writeResumeName(null);
  }

  function handleSignedIn(user: Me) {
    setMe(user);
    setNotice(null);
    writeResumeName(user.name);
  }

  if (restoring) {
    return (
      <div className="grid min-h-dvh place-items-center px-6">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <BucketMark className="h-10 w-10 animate-pulse text-primary" />
          <p className="text-sm">Opening the shop…</p>
        </div>
      </div>
    );
  }

  if (!me) {
    return (
      <SignInScreen
        initialName={resumeName ?? ""}
        notice={notice}
        onSignedIn={handleSignedIn}
      />
    );
  }

  return (
    <div className="min-h-dvh">
      <Header
        me={me}
        unseen={wantsQuery.data?.unseen ?? 0}
        wants={wantsQuery.data?.wants ?? []}
        onMarkSeen={() => seenMutation.mutate()}
        markingSeen={seenMutation.isPending}
      />
      <Shop
        me={me}
        items={itemsQuery.data}
        loading={itemsQuery.isLoading}
        error={itemsQuery.isError}
        onWant={(itemId) => wantMutation.mutate(itemId)}
        pendingItemId={wantMutation.isPending ? wantMutation.variables : undefined}
        onItemAdded={() => {
          queryClient.invalidateQueries({ queryKey: ["/api/items"] });
        }}
      />
      <Toasts toasts={toasts} onDismiss={(id) => setToasts((c) => c.filter((t) => t.id !== id))} />
    </div>
  );
}

function SignInScreen({
  initialName,
  notice,
  onSignedIn,
}: {
  initialName: string;
  notice: string | null;
  onSignedIn: (user: Me) => void;
}) {
  const [name, setName] = useState(initialName);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const passRef = useRef<HTMLInputElement | null>(null);

  const isOwnerName = name.trim().toLowerCase() === ADMIN_NAME;

  useEffect(() => {
    if (initialName && initialName.trim().toLowerCase() === ADMIN_NAME) {
      passRef.current?.focus();
    }
  }, [initialName]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNoticeDismissed(true);
    try {
      const data = await api<{ user: Me }>("/api/session", {
        method: "POST",
        body: {
          name: name.trim(),
          passcode: passcode.trim() ? passcode.trim() : undefined,
        },
      });
      onSignedIn(data.user);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center px-5 py-12">
      <div className="w-full max-w-lg">
        <div className="flex items-center gap-3">
          <BucketMark className="h-11 w-11 text-primary" />
          <div>
            <p className="font-display text-xl leading-none">Bucket Store</p>
            <p className="mt-1 text-xs uppercase tracking-[0.18em] text-muted-foreground">
              One bucket at a time
            </p>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="mt-7 rounded-2xl border border-card-border bg-card p-6 shadow-sm sm:p-8"
        >
          <h1 className="font-display text-xl">What's your real name?</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            We keep one name per person. Whatever you type is what the shop owner
            sees when you want something.
          </p>

          <label
            htmlFor="name"
            className="mt-6 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
          >
            Your name
          </label>
          <input
            id="name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            autoFocus
            placeholder="e.g. Maya R."
            data-testid="input-name"
            className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none"
          />

          {isOwnerName && (
            <div className="mt-4 rounded-lg border border-primary/25 bg-primary/5 p-3">
              <label
                htmlFor="passcode"
                className="block text-xs font-semibold uppercase tracking-[0.12em] text-primary"
              >
                Owner passcode
              </label>
              <input
                id="passcode"
                name="passcode"
                ref={passRef}
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                type="password"
                autoComplete="off"
                placeholder="Your secret"
                data-testid="input-passcode"
                className="mt-2 h-11 w-full rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none"
              />
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                This name is the shop owner. First time here? Pick a passcode — 4
                characters or more — and it becomes yours. After that, the same
                passcode signs you back in.
              </p>
            </div>
          )}

          {notice && !noticeDismissed && (
            <p className="mt-4 rounded-lg border border-border bg-secondary px-3 py-2 text-sm text-foreground/80">
              {notice}
            </p>
          )}

          {error && (
            <p
              role="alert"
              data-testid="text-signin-error"
              className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || name.trim().length < 2}
            data-testid="button-enter-store"
            className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Opening…" : "Enter the store"}
          </button>

          <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
            Pick the name you want to keep. After this, only the shop owner can
            change it.
          </p>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Shop owner? Sign in with your name and passcode to see every want.
          </p>
        </form>
      </div>
    </div>
  );
}

function Header({
  me,
  unseen,
  wants,
  onMarkSeen,
  markingSeen,
}: {
  me: Me;
  unseen: number;
  wants: WantRow[];
  onMarkSeen: () => void;
  markingSeen: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
        <BucketMark className="h-7 w-7 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="font-display text-lg leading-none">Bucket Store</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground sm:hidden">
            {me.name} · {me.isAdmin ? "shop owner" : "shopper"}
          </p>
          <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
            One name per person, one want at a time
          </p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="mr-1 hidden text-right sm:block">
            <p className="max-w-[12rem] truncate text-sm font-medium" data-testid="text-current-user">
              {me.name}
            </p>
            <p className="text-xs text-primary">
              {me.isAdmin ? "shop owner" : "shopper"}
            </p>
          </div>

          {me.isAdmin && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                aria-expanded={open}
                aria-label={
                  unseen > 0
                    ? `Notifications, ${unseen} new`
                    : "Notifications"
                }
                data-testid="button-notifications"
                className="relative grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-foreground transition hover:bg-secondary"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unseen > 0 && (
                  <span
                    className="absolute -right-1 -top-1 grid min-w-[20px] place-items-center rounded-full bg-primary px-1 text-[11px] font-semibold leading-5 text-primary-foreground"
                    data-testid="badge-unseen-count"
                  >
                    {unseen > 9 ? "9+" : unseen}
                  </span>
                )}
              </button>

              {open && (
                <>
                  <button
                    type="button"
                    aria-label="Close notifications"
                    onClick={() => setOpen(false)}
                    className="fixed inset-0 z-30 cursor-default"
                  />
                  <div
                    className="absolute right-0 top-12 z-40 w-[min(22rem,calc(100vw-2.5rem))] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
                    data-testid="panel-notifications"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                      <p className="text-sm font-semibold">Wants</p>
                      <button
                        type="button"
                        onClick={onMarkSeen}
                        disabled={markingSeen || unseen === 0}
                        data-testid="button-mark-seen"
                        className="text-xs font-medium text-primary transition hover:underline disabled:text-muted-foreground disabled:no-underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <ul className="max-h-80 overflow-y-auto" role="list">
                      {wants.length === 0 && (
                        <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                          No wants yet. When someone taps Want, it lands here.
                        </li>
                      )}
                      {wants.map((want) => (
                        <li
                          key={want.id}
                          className="flex items-start gap-3 border-b border-border/60 px-4 py-3 last:border-b-0"
                          data-testid={`row-want-${want.id}`}
                        >
                          <span
                            className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                              want.seen === 0 ? "bg-primary" : "bg-border"
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm leading-snug">
                              <span className="font-semibold">{want.userName}</span>{" "}
                              wants{" "}
                              <span className="font-semibold">{want.itemName}</span>
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {formatDistanceToNow(new Date(want.createdAt))} ago
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>
          )}

          {me.isAdmin && <PeopleManager me={me} />}
        </div>
      </div>
    </header>
  );
}

function PeopleManager({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const usersQuery = useQuery<{ users: PersonRow[] }>({
    queryKey: ["/api/users", me.id],
    queryFn: () => api<{ users: PersonRow[] }>("/api/users", { userId: me.id }),
    enabled: open,
    refetchInterval: open ? 15000 : false,
  });

  const renameMutation = useMutation({
    mutationFn: (vars: { id: number; name: string }) =>
      api<{ user: { id: number; name: string } }>(`/api/users/${vars.id}/name`, {
        method: "PATCH",
        userId: me.id,
        body: { name: vars.name },
      }),
    onSuccess: () => {
      setEditingId(null);
      setDraft("");
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/wants"] });
    },
    onError: (caught) =>
      setError(
        caught instanceof ApiError ? caught.message : "Could not change that name.",
      ),
  });

  function startEditing(person: PersonRow) {
    setEditingId(person.id);
    setDraft(person.name);
    setError(null);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="Manage names"
        data-testid="button-people"
        className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition hover:bg-secondary"
      >
        <Users className="h-[16px] w-[16px]" />
        <span className="hidden sm:inline">Names</span>
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close names"
            onClick={() => {
              setOpen(false);
              setEditingId(null);
              setError(null);
            }}
            className="fixed inset-0 z-30 cursor-default"
          />
          <div
            className="absolute right-0 top-12 z-40 w-[min(24rem,calc(100vw-2.5rem))] overflow-hidden rounded-xl border border-border bg-card shadow-lg"
            data-testid="panel-people"
          >
            <div className="border-b border-border px-4 py-3">
              <p className="text-sm font-semibold">Names</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                People can't rename themselves. You can fix a name here and their
                wants follow the new name.
              </p>
            </div>

            {error && (
              <p
                role="alert"
                className="border-b border-destructive/30 bg-destructive/5 px-4 py-2 text-xs text-destructive"
                data-testid="text-rename-error"
              >
                {error}
              </p>
            )}

            <ul className="max-h-80 overflow-y-auto" role="list">
              {usersQuery.isLoading && (
                <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Loading names…
                </li>
              )}
              {(usersQuery.data?.users ?? []).map((person) => {
                const editing = editingId === person.id;
                return (
                  <li
                    key={person.id}
                    className="border-b border-border/60 px-4 py-3 last:border-b-0"
                    data-testid={`row-person-${person.id}`}
                  >
                    {editing ? (
                      <div>
                        <label
                          htmlFor={`rename-${person.id}`}
                          className="text-xs font-medium text-muted-foreground"
                        >
                          New name for {person.name}
                        </label>
                        <input
                          id={`rename-${person.id}`}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          autoFocus
                          data-testid={`input-rename-${person.id}`}
                          className="mt-1.5 h-9 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-primary focus-visible:outline-none"
                        />
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              renameMutation.mutate({ id: person.id, name: draft.trim() })
                            }
                            disabled={
                              renameMutation.isPending ||
                              draft.trim().length < 2 ||
                              draft.trim() === person.name
                            }
                            data-testid={`button-save-name-${person.id}`}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setDraft("");
                              setError(null);
                            }}
                            data-testid={`button-cancel-name-${person.id}`}
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p
                            className="truncate text-sm font-medium"
                            data-testid={`text-person-${person.id}`}
                          >
                            {person.name}
                          </p>
                          <p className="mt-0.5 text-xs text-primary">
                            {person.isAdmin ? "shop owner" : "shopper"}
                          </p>
                        </div>
                        {person.isAdmin ? (
                          <span className="shrink-0 rounded-full border border-border px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                            can't be renamed
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startEditing(person)}
                            aria-label={`Change ${person.name}'s name`}
                            data-testid={`button-edit-name-${person.id}`}
                            className="shrink-0 rounded-lg border border-border p-1.5 text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
              {usersQuery.data && usersQuery.data.users.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nobody has signed in yet.
                </li>
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function Shop({
  me,
  items,
  loading,
  error,
  onWant,
  pendingItemId,
  onItemAdded,
}: {
  me: Me;
  items: ItemRow[] | undefined;
  loading: boolean;
  error: boolean;
  onWant: (itemId: number) => void;
  pendingItemId: number | undefined;
  onItemAdded: () => void;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <main className="mx-auto max-w-5xl px-5 pb-20 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl">Shop menu</h1>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">
            Press Want on anything you'd like. The shop owner sees your name and
            the item right away.
          </p>
        </div>
        {me.isAdmin && !adding && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            data-testid="button-add-item"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add item
          </button>
        )}
      </div>

      {loading && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <div
              key={key}
              className="h-52 animate-pulse rounded-2xl border border-card-border bg-card"
            />
          ))}
        </div>
      )}

      {error && !loading && (
        <p className="mt-6 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          The shop didn't load. Refresh to try again.
        </p>
      )}

      {!loading && !error && (items ?? []).length === 0 && !adding && (
        <div
          className="mt-8 rounded-2xl border border-dashed border-border bg-card/60 px-6 py-14 text-center"
          data-testid="empty-shop"
        >
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-secondary text-muted-foreground">
            <BucketMark className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-lg">The shelves are empty</h2>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">
            {me.isAdmin
              ? "Add the first item so people have something to want."
              : "Check back soon. The shop owner is still stocking the shelves."}
          </p>
          {me.isAdmin && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              data-testid="button-add-first-item"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Add the first item
            </button>
          )}
        </div>
      )}

      {!loading && !error && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {adding && (
            <AddItemCard
              userId={me.id}
              onCancel={() => setAdding(false)}
              onAdded={() => {
                setAdding(false);
                onItemAdded();
              }}
            />
          )}
          {(items ?? []).map((item, index) => (
            <ItemCard
              key={item.id}
              item={item}
              index={index}
              pending={pendingItemId === item.id}
              onWant={() => onWant(item.id)}
            />
          ))}
        </div>
      )}
    </main>
  );
}

function ItemCard({
  item,
  index,
  pending,
  onWant,
}: {
  item: ItemRow;
  index: number;
  pending: boolean;
  onWant: () => void;
}) {
  const tint = ART_TINTS[index % ART_TINTS.length];

  return (
    <article
      className="flex flex-col overflow-hidden rounded-2xl border border-card-border bg-card shadow-xs"
      data-testid={`card-item-${item.id}`}
    >
      <div
        className="relative aspect-[16/10] w-full overflow-hidden border-b border-card-border"
        style={item.image ? undefined : { backgroundColor: tint.bg }}
      >
        {item.image ? (
          <img
            src={item.image}
            alt={item.name}
            loading="lazy"
            className="h-full w-full object-cover"
            data-testid={`img-item-${item.id}`}
          />
        ) : (
          <div
            className="grid h-full w-full place-items-center"
            style={{ color: tint.fg }}
          >
            <BucketMark className="h-12 w-12" />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <h2
            className="min-w-0 break-words text-base font-semibold leading-tight"
            data-testid={`text-item-name-${item.id}`}
          >
            {item.name}
          </h2>
          <p
            className="shrink-0 text-sm font-semibold text-primary"
            data-testid={`text-item-price-${item.id}`}
          >
            {item.price}
          </p>
        </div>

        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {item.description || "No notes on this one yet."}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span
            className="text-xs text-muted-foreground"
            data-testid={`text-want-count-${item.id}`}
          >
            {item.wantCount === 0
              ? "No wants yet"
              : `${item.wantCount} ${item.wantCount === 1 ? "person wants" : "people want"} this`}
          </span>
          <button
            type="button"
            onClick={onWant}
            disabled={pending}
            aria-pressed={item.wanted}
            data-testid={`button-want-${item.id}`}
            className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-semibold transition disabled:opacity-60 ${
              item.wanted
                ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                : "border-border bg-card text-foreground hover:border-primary/50 hover:bg-secondary"
            }`}
          >
            {item.wanted ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Wanted
              </>
            ) : (
              "Want"
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

function AddItemCard({
  userId,
  onCancel,
  onAdded,
}: {
  userId: number;
  onCancel: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImageBusy(true);
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      if (dataUrl.length > MAX_IMAGE_CHARS) {
        setError("That photo is too large. Try a smaller one.");
      } else {
        setImage(dataUrl);
        setError(null);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read that image.");
    } finally {
      setImageBusy(false);
    }
  };

  const addMutation = useMutation({
    mutationFn: () =>
      api<ItemRow>("/api/items", {
        method: "POST",
        userId,
        body: {
          name: name.trim(),
          price: price.trim(),
          description: description.trim(),
          image: image ?? null,
        },
      }),
    onSuccess: () => onAdded(),
    onError: (caught) =>
      setError(
        caught instanceof ApiError ? caught.message : "Could not add that item.",
      ),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim().length < 2) {
          setError("Give the item a name.");
          return;
        }
        setError(null);
        addMutation.mutate();
      }}
      className="flex flex-col rounded-2xl border border-dashed border-primary/40 bg-card p-5"
      data-testid="form-add-item"
    >
      <p className="text-sm font-semibold">New item</p>

      <label htmlFor="new-item-name" className="mt-3 text-xs font-medium text-muted-foreground">
        Item name
      </label>
      <input
        id="new-item-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        autoFocus
        placeholder="Rubber Bucket"
        data-testid="input-item-name"
        className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-primary focus-visible:outline-none"
      />

      <label htmlFor="new-item-price" className="mt-3 text-xs font-medium text-muted-foreground">
        Price
      </label>
      <input
        id="new-item-price"
        value={price}
        onChange={(event) => setPrice(event.target.value)}
        placeholder="$15"
        data-testid="input-item-price"
        className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-primary focus-visible:outline-none"
      />

      <label htmlFor="new-item-desc" className="mt-3 text-xs font-medium text-muted-foreground">
        Short note
      </label>
      <input
        id="new-item-desc"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder="Squeaks when squeezed."
        data-testid="input-item-description"
        className="mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:border-primary focus-visible:outline-none"
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={handleFile}
        className="hidden"
        data-testid="input-item-image"
      />
      <p className="mt-3 text-xs font-medium text-muted-foreground">Photo</p>
      {image ? (
        <div className="mt-1.5 overflow-hidden rounded-lg border border-border">
          <img
            src={image}
            alt="Selected item preview"
            className="h-28 w-full object-cover"
            data-testid="preview-item-image"
          />
          <div className="flex items-center justify-between gap-2 bg-secondary/60 px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              data-testid="button-replace-image"
              className="text-xs font-semibold text-foreground transition hover:text-primary"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => setImage(null)}
              data-testid="button-remove-image"
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition hover:text-destructive"
            >
              <X className="h-3 w-3" />
              Remove
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={imageBusy}
          data-testid="button-pick-image"
          className="mt-1.5 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-background px-3 py-3 text-xs font-medium text-muted-foreground transition hover:border-primary/50 hover:text-foreground disabled:opacity-60"
        >
          <ImagePlus className="h-4 w-4" />
          {imageBusy ? "Reading photo…" : "Add a photo (optional)"}
        </button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          {error}
        </p>
      )}

      <div className="mt-auto flex gap-2 pt-4">
        <button
          type="submit"
          disabled={addMutation.isPending}
          data-testid="button-save-item"
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
        >
          {addMutation.isPending ? "Adding…" : "Add to shelf"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          data-testid="button-cancel-add"
          className="rounded-lg border border-border px-3.5 py-2 text-sm font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[min(20rem,calc(100vw-2.5rem))] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-primary/30 bg-card p-3.5 shadow-lg"
          data-testid={`toast-want-${toast.id}`}
        >
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <Bell className="h-4 w-4" />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-snug">{toast.text}</p>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="rounded-md p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
