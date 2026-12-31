import test, { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { NextFunction, Request, Response } from "express";
import prisma from "../src/config/prisma";
import {
  addEmailAlias,
  getEmailAliases,
  getSessionMapCoordinates,
  getTrustedDevices,
  registerDeviceLocation,
  removeEmailAlias,
  renameTrustedDevice,
} from "../src/controllers/auth.controller";
import { ApiError } from "../src/utils/ApiError";

interface UserDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
}

const userDelegate = prisma.user as unknown as UserDelegate;
const originalFindUnique = userDelegate.findUnique;

afterEach(() => {
  userDelegate.findUnique = originalFindUnique;
});

class FakeResponse {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: Record<string, unknown> | null = null;

  setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  getHeader(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  json(payload: Record<string, unknown>): this {
    this.body = payload;
    return this;
  }
}

type Handler = (req: Request, res: Response, next: NextFunction) => void;

const makeRequest = (options: {
  body?: Record<string, unknown>;
  params?: Record<string, string>;
} = {}) =>
  ({
    user: { id: "user-1" },
    body: options.body ?? {},
    params: options.params ?? {},
    query: {},
    headers: {},
    socket: { remoteAddress: "127.0.0.1" },
  }) as unknown as Request;

const invoke = async (handler: Handler, request: Request) => {
  const res = new FakeResponse();
  let nextCalled = false;
  let nextErr: unknown;
  handler(request, res as unknown as Response, ((err?: unknown) => {
    nextCalled = true;
    nextErr = err;
  }) as NextFunction);
  await new Promise<void>((resolve) => setImmediate(resolve));
  return { res, nextCalled, nextErr };
};

const mockUser = () => {
  userDelegate.findUnique = async () => ({
    id: "user-1",
    email: "user@example.com",
    name: "User One",
  });
};

describe("Auth controller device location and rename handlers", () => {
  it("registers a trimmed location and rejects invalid coordinates", async () => {
    mockUser();

    const ok = await invoke(
      registerDeviceLocation,
      makeRequest({
        body: {
          deviceId: "  device-1  ",
          locationData: { lat: -33.86, lng: 151.2, name: "  Sydney  " },
        },
      }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { deviceId: string }).deviceId, "device-1");
    assert.equal((ok.res.body?.data as { location: string }).location, "Sydney");

    for (const body of [
      { deviceId: "  ", locationData: { lat: 0, lng: 0, name: "HQ" } },
      { deviceId: "device-1", locationData: { lat: 91, lng: 0, name: "HQ" } },
      { deviceId: "device-1", locationData: { lat: 0, lng: -181, name: "HQ" } },
      { deviceId: "device-1", locationData: { lat: 0, lng: 0, name: "  " } },
      { deviceId: "device-1", locationData: { lat: Number.NaN, lng: 0, name: "HQ" } },
      { deviceId: "device-1" },
    ]) {
      const result = await invoke(registerDeviceLocation, makeRequest({ body }));
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
    }
  });

  it("renames a trusted device using the path id and validates the new name", async () => {
    mockUser();

    const ok = await invoke(
      renameTrustedDevice,
      makeRequest({
        params: { deviceId: "  device-1  " },
        body: { newName: "  Work laptop  " },
      }),
    );
    assert.equal(ok.nextCalled, false);
    assert.equal((ok.res.body?.data as { deviceId: string }).deviceId, "device-1");
    assert.equal((ok.res.body?.data as { newName: string }).newName, "Work laptop");

    for (const [params, body] of [
      [{ deviceId: "  " }, { newName: "Laptop" }],
      [{ deviceId: "device-1" }, { newName: 42 }],
      [{ deviceId: "device-1" }, { newName: "   " }],
      [{ deviceId: "device-1" }, { newName: "n".repeat(81) }],
    ] as Array<[Record<string, string>, Record<string, unknown>]>) {
      const result = await invoke(
        renameTrustedDevice,
        makeRequest({ params, body }),
      );
      assert.ok(result.nextErr instanceof ApiError);
      assert.equal((result.nextErr as ApiError).statusCode, 400);
    }
  });

  it("lists trusted devices and session map coordinates", async () => {
    mockUser();

    const devices = await invoke(getTrustedDevices, makeRequest());
    assert.equal(devices.nextCalled, false);
    assert.equal((devices.res.body?.data as { totalTrustedDevices: number }).totalTrustedDevices, 2);

    const map = await invoke(getSessionMapCoordinates, makeRequest());
    assert.equal(map.nextCalled, false);
    assert.equal((map.res.body?.data as { coordinates: unknown[] }).coordinates.length, 2);
  });
});

describe("Auth controller email alias handlers", () => {
  it("lists, adds, and removes aliases with normalized addresses", async () => {
    mockUser();

    const listed = await invoke(getEmailAliases, makeRequest());
    assert.equal(listed.nextCalled, false);
    assert.equal((listed.res.body?.data as { aliases: unknown[] }).aliases.length, 2);

    const added = await invoke(
      addEmailAlias,
      makeRequest({ body: { aliasEmail: "  Work+Jobs@Example.COM " } }),
    );
    assert.equal(added.nextCalled, false);
    assert.equal(added.res.statusCode, 201);
    assert.equal((added.res.body?.data as { addedAlias: string }).addedAlias, "work+jobs@example.com");

    const removed = await invoke(
      removeEmailAlias,
      makeRequest({ body: { aliasEmail: "  Work+Jobs@Example.COM " } }),
    );
    assert.equal(removed.nextCalled, false);
    assert.equal((removed.res.body?.data as { removedAlias: string }).removedAlias, "work+jobs@example.com");
  });

  it("rejects malformed alias emails", async () => {
    mockUser();

    for (const handler of [addEmailAlias, removeEmailAlias]) {
      for (const aliasEmail of ["", "not-an-email", 42]) {
        const result = await invoke(handler, makeRequest({ body: { aliasEmail } }));
        assert.ok(result.nextErr instanceof ApiError);
        assert.equal((result.nextErr as ApiError).statusCode, 400);
      }
    }
  });
});
