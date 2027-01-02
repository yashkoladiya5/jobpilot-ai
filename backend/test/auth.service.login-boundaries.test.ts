import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { AuthService } from "../src/services/auth.service";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const delegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = delegate.findUnique;

afterEach(() => {
  delegate.findUnique = originalFindUnique;
});

describe("AuthService.login guard boundaries", () => {
  it("allows long-but-valid passwords without control characters", async () => {
    const hashes = await import("bcryptjs");
    const password = `Valid1!${"a".repeat(120)}`;
    const passwordHash = await hashes.default.hash(password, 4);
    delegate.findUnique = async () => ({
      id: "u1",
      email: "user@example.com",
      name: "User",
      passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const service = new AuthService();
    const user = await service.login("user@example.com", password);
    assert.equal(user.email, "user@example.com");
    assert.equal("passwordHash" in user, false);
  });

  it("allows tab-free normal punctuation in passwords", async () => {
    const hashes = await import("bcryptjs");
    const password = "My P@ssw0rd! (2026)";
    const passwordHash = await hashes.default.hash(password, 4);
    delegate.findUnique = async () => ({
      id: "u1",
      email: "user@example.com",
      name: "User",
      passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const service = new AuthService();
    const user = await service.login("user@example.com", password);
    assert.equal(user.id, "u1");
  });
});
