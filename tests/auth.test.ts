import type { SupabaseClient, User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMock = vi.fn();

vi.mock("@/lib/supabase", () => ({
  supabase: () => supabaseMock(),
}));

import { emailAutorise, emailsAutorises, requireUser } from "@/lib/auth";

const ORIGINAL_EMAILS = process.env.EMAILS_AUTORISES;

beforeEach(() => {
  supabaseMock.mockReset();
  delete process.env.EMAILS_AUTORISES;
});

afterEach(() => {
  if (ORIGINAL_EMAILS === undefined) {
    delete process.env.EMAILS_AUTORISES;
  } else {
    process.env.EMAILS_AUTORISES = ORIGINAL_EMAILS;
  }
});

describe("emailsAutorises & emailAutorise", () => {
  it("refuse tout si EMAILS_AUTORISES est vide ou absente", () => {
    expect(emailsAutorises("")).toEqual([]);
    expect(emailAutorise("alice@example.com")).toBe(false);
    expect(emailAutorise("alice@example.com", [])).toBe(false);
  });

  it("normalise la casse et les espaces sur plusieurs adresses", () => {
    process.env.EMAILS_AUTORISES = "  Alice@Example.COM , , bob@Test.fr  ";
    expect(emailsAutorises()).toEqual(["alice@example.com", "bob@test.fr"]);
    expect(emailAutorise("ALICE@example.com")).toBe(true);
    expect(emailAutorise("  bob@test.fr  ")).toBe(true);
  });

  it("rejette les adresses absentes de la liste blanche ou invalides", () => {
    process.env.EMAILS_AUTORISES = "alice@example.com";
    expect(emailAutorise("intrus@example.com")).toBe(false);
    expect(emailAutorise(null)).toBe(false);
    expect(emailAutorise(undefined)).toBe(false);
    expect(emailAutorise("")).toBe(false);
  });
});

describe("requireUser", () => {
  it("retourne 401 si le client Supabase ne peut pas être initialisé", async () => {
    supabaseMock.mockRejectedValueOnce(new Error("env manquante"));

    const res = await requireUser();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.response.status).toBe(401);
      expect(await res.response.json()).toEqual({ erreur: "Non connecté." });
    }
  });

  it("retourne 401 si aucun utilisateur n'est connecté", async () => {
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    } as unknown as SupabaseClient;
    supabaseMock.mockResolvedValueOnce(client);

    const res = await requireUser();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
      expect(res.response.status).toBe(401);
    }
  });

  it("retourne 401 si Supabase renvoie une erreur de session", async () => {
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: new Error("JWT expiré") }),
      },
    } as unknown as SupabaseClient;
    supabaseMock.mockResolvedValueOnce(client);

    const res = await requireUser();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(401);
    }
  });

  it("retourne 403 si l'utilisateur connecté n'est pas dans EMAILS_AUTORISES", async () => {
    process.env.EMAILS_AUTORISES = "autorise@example.com";
    const user = { id: "user-1", email: "autre@example.com" } as User;
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      },
    } as unknown as SupabaseClient;
    supabaseMock.mockResolvedValueOnce(client);

    const res = await requireUser();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(403);
      expect(res.response.status).toBe(403);
      expect(await res.response.json()).toEqual({ erreur: "Compte non autorisé." });
    }
  });

  it("retourne ok avec user et supabase si l'utilisateur est autorisé", async () => {
    process.env.EMAILS_AUTORISES = "autorise@example.com, second@example.com";
    const user = { id: "user-42", email: "Autorise@Example.com" } as User;
    const client = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      },
    } as unknown as SupabaseClient;
    supabaseMock.mockResolvedValueOnce(client);

    const res = await requireUser();
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.user).toBe(user);
      expect(res.supabase).toBe(client);
    }
  });
});
