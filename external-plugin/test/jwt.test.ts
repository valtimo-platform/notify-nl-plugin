/*
 * Copyright 2015-2026 Ritense BV, the Netherlands.
 *
 * Licensed under EUPL, Version 1.2 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * https://joinup.ec.europa.eu/collection/eupl/eupl-text-eupl-12
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" basis,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MailError } from "../src/errors.js";
import { createToken, parseApiKey } from "../src/jwt.js";

const SERVICE_ID = "1c4a9b4e-6c1a-4f9e-8c3b-9f0d9f8e7a6b";
const SECRET_KEY = "2b3c4d5e-6f70-4182-9394-a5b6c7d8e9f0";
const NOW_MS = 1_765_100_000_123;

// Computed independently with node:crypto: {"alg":"HS256"}.{"iss":SERVICE_ID,"iat":1765100000}.
const KNOWN_TOKEN =
  "eyJhbGciOiJIUzI1NiJ9." +
  "eyJpc3MiOiIxYzRhOWI0ZS02YzFhLTRmOWUtOGMzYi05ZjBkOWY4ZTdhNmIiLCJpYXQiOjE3NjUxMDAwMDB9." +
  "JkWVvwGq0m6TOaReu8Wb27y05lSCTfCoG7c7Saal6iw";

function decode(part: string): unknown {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

describe("parseApiKey", () => {
  it("takes the two trailing UUIDs when the name contains hyphens", () => {
    expect(parseApiKey(`my-notify-nl-key-${SERVICE_ID}-${SECRET_KEY}`)).toEqual({
      serviceId: SERVICE_ID,
      secretKey: SECRET_KEY,
    });
  });

  it("accepts a name without hyphens", () => {
    expect(parseApiKey(`mykey-${SERVICE_ID}-${SECRET_KEY}`)).toEqual({ serviceId: SERVICE_ID, secretKey: SECRET_KEY });
  });

  it("lower-cases the UUIDs like java.util.UUID and trims whitespace", () => {
    expect(parseApiKey(`  Key-${SERVICE_ID.toUpperCase()}-${SECRET_KEY.toUpperCase()}\n`)).toEqual({
      serviceId: SERVICE_ID,
      secretKey: SECRET_KEY,
    });
  });

  it.each([
    "no-uuids-here",
    `${SERVICE_ID}-${SECRET_KEY}`,
    `name-${SERVICE_ID}`,
    `name-${SERVICE_ID}-${SECRET_KEY}x`,
    `name-${SERVICE_ID}-${SECRET_KEY.slice(0, -1)}`,
  ])("rejects %j without exposing it", (apiKey) => {
    let error: unknown;
    try {
      parseApiKey(apiKey);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MailError);
    expect((error as MailError).errorCode).toBe("INVALID_CONFIGURATION");
    expect((error as MailError).errorMessage).not.toContain(apiKey);
    expect((error as MailError).errorMessage).not.toContain(SECRET_KEY);
  });
});

describe("createToken", () => {
  it("matches a token computed independently with node:crypto", () => {
    expect(createToken(`key-${SERVICE_ID}-${SECRET_KEY}`, NOW_MS)).toBe(KNOWN_TOKEN);
  });

  it("carries iss and iat in seconds, signed with the secret key's text", () => {
    const token = createToken(`a-b-${SERVICE_ID}-${SECRET_KEY}`, 1_000_999);
    const [header, payload, signature] = token.split(".");
    expect(decode(header)).toEqual({ alg: "HS256" });
    expect(decode(payload)).toEqual({ iss: SERVICE_ID, iat: 1000 });
    expect(signature).toBe(createHmac("sha256", SECRET_KEY).update(`${header}.${payload}`).digest("base64url"));
  });

  it("is not signed with the service id", () => {
    const [header, payload, signature] = createToken(`k-${SERVICE_ID}-${SECRET_KEY}`, NOW_MS).split(".");
    expect(signature).not.toBe(createHmac("sha256", SERVICE_ID).update(`${header}.${payload}`).digest("base64url"));
  });
});
