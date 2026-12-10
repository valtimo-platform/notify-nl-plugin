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
import {
  buildEmailBody,
  buildSendCall,
  endpoint,
  mapHttpError,
  providerMessage,
  readConfiguration,
  readRenderedTemplateId,
  sendEmail,
  type HttpCall,
  type HttpReply,
} from "../src/notifynl.js";

const SERVICE_ID = "1c4a9b4e-6c1a-4f9e-8c3b-9f0d9f8e7a6b";
const SECRET_KEY = "2b3c4d5e-6f70-4182-9394-a5b6c7d8e9f0";
const config = { notifyUrl: "https://api.notifynl.nl", apiKey: `test-key-${SERVICE_ID}-${SECRET_KEY}` };
const request = { emailAddress: "jane@example.nl", templateId: "tpl-1", personalisation: { name: "Jane" } };

// Shape from the classic EmailResponse.
const created = {
  id: "740e5834-3a29-46b4-9a6f-16142fde533a",
  reference: null,
  uri: "https://api.notifynl.nl/v2/notifications/740e5834-3a29-46b4-9a6f-16142fde533a",
  template: { id: "tpl-1", version: 1, uri: "https://api.notifynl.nl/v2/template/tpl-1" },
  content: { subject: "Hello", body: "Dear Jane", from_email: "noreply@notifynl.nl" },
  scheduled_for: null,
};

function errorOf(fn: () => unknown): MailError {
  try {
    fn();
  } catch (e) {
    if (e instanceof MailError) return e;
    throw e;
  }
  throw new Error("expected a MailError");
}

describe("readRenderedTemplateId", () => {
  it("reads the trimmed id", () => {
    expect(readRenderedTemplateId({ ...config, renderedTemplateId: " tpl-r " })).toBe("tpl-r");
  });

  it.each([undefined, "", "  ", 5])("refuses %j with INVALID_CONFIGURATION telling the admin what to set", (value) => {
    const error = errorOf(() => readRenderedTemplateId({ ...config, renderedTemplateId: value }));
    expect(error.errorCode).toBe("INVALID_CONFIGURATION");
    expect(error.errorMessage).toContain("renderedTemplateId");
    expect(error.errorMessage).toContain("((subject))");
    expect(error.errorMessage).toContain("((body))");
  });
});

describe("readConfiguration", () => {
  it("reads both properties", () => {
    expect(readConfiguration({ notifyUrl: " https://api.notifynl.nl ", apiKey: config.apiKey })).toEqual(config);
  });

  it.each([
    ["missing URL", { apiKey: config.apiKey }],
    ["blank URL", { notifyUrl: " ", apiKey: config.apiKey }],
    ["URL without scheme", { notifyUrl: "api.notifynl.nl", apiKey: config.apiKey }],
    ["non-http URL", { notifyUrl: "ftp://api.notifynl.nl", apiKey: config.apiKey }],
    ["missing API key", { notifyUrl: config.notifyUrl }],
    ["non-string API key", { notifyUrl: config.notifyUrl, apiKey: 42 }],
  ])("reports a %s as INVALID_CONFIGURATION without values", (_, configuration) => {
    const error = errorOf(() => readConfiguration(configuration));
    expect(error.errorCode).toBe("INVALID_CONFIGURATION");
    expect(error.errorMessage).not.toContain(config.apiKey);
  });
});

describe("endpoint", () => {
  it.each([
    ["https://api.notifynl.nl", "https://api.notifynl.nl/v2/notifications/email"],
    ["https://api.notifynl.nl/", "https://api.notifynl.nl/v2/notifications/email"],
    ["https://gw.example.nl/notify", "https://gw.example.nl/notify/v2/notifications/email"],
    ["https://gw.example.nl:8443/notify/?x=1", "https://gw.example.nl:8443/notify/v2/notifications/email"],
  ])("appends the path to %s", (base, expected) => {
    expect(endpoint(base, "/v2/notifications/email")).toBe(expected);
  });
});

describe("buildEmailBody", () => {
  it("uses the NotifyNL field names", () => {
    expect(buildEmailBody({ ...request, reference: "ref", replyToId: "reply-id" })).toEqual({
      email_address: "jane@example.nl",
      template_id: "tpl-1",
      personalisation: { name: "Jane" },
      reference: "ref",
      email_reply_to_id: "reply-id",
    });
  });

  it("leaves out empty fields, as the classic NON_EMPTY", () => {
    expect(buildEmailBody({ ...request, personalisation: {} })).toEqual({
      email_address: "jane@example.nl",
      template_id: "tpl-1",
    });
  });
});

describe("buildSendCall", () => {
  it("posts JSON with a bearer JWT", () => {
    const call = buildSendCall(config, { ...request, reference: "ref" }, 1_765_100_000_000);
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.notifynl.nl/v2/notifications/email");
    expect(call.headers?.["Content-Type"]).toBe("application/json");
    expect(call.headers?.Accept).toBe("application/json");
    expect(JSON.parse(call.body!)).toEqual({
      email_address: "jane@example.nl",
      template_id: "tpl-1",
      personalisation: { name: "Jane" },
      reference: "ref",
    });
    const token = call.headers!.Authorization.replace(/^Bearer /, "");
    const [header, payload, signature] = token.split(".");
    expect(JSON.parse(Buffer.from(payload, "base64url").toString())).toEqual({ iss: SERVICE_ID, iat: 1_765_100_000 });
    expect(signature).toBe(createHmac("sha256", SECRET_KEY).update(`${header}.${payload}`).digest("base64url"));
  });

  it("refuses a malformed API key before any request", () => {
    expect(errorOf(() => buildSendCall({ ...config, apiKey: "nope" }, request, 0)).errorCode).toBe("INVALID_CONFIGURATION");
  });
});

describe("sendEmail", () => {
  it("returns the notification id as messageId", () => {
    const calls: HttpCall[] = [];
    const http = (call: HttpCall): HttpReply => {
      calls.push(call);
      return { status: 201, headers: {}, body: created };
    };
    expect(sendEmail(http, config, request, 0)).toEqual({ messageId: created.id });
    expect(calls).toHaveLength(1);
  });

  it("returns null when NotifyNL sends no id", () => {
    expect(sendEmail(() => ({ status: 201, headers: {}, body: "" }), config, request, 0)).toEqual({ messageId: null });
  });

  it("maps a NotifyNL 400 to PROVIDER_REJECTED with its message, not the body", () => {
    const body = {
      status_code: 400,
      errors: [{ error: "BadRequestError", message: "Can't send to this recipient using a team-only API key" }],
    };
    const error = errorOf(() => sendEmail(() => ({ status: 400, headers: {}, body }), config, request, 0));
    expect(error.errorCode).toBe("PROVIDER_REJECTED");
    expect(error.errorMessage).toBe(
      "NotifyNL send failed with HTTP 400: Can't send to this recipient using a team-only API key"
    );
    expect(error.errorMessage).not.toContain(SECRET_KEY);
    expect(error.errorMessage).not.toContain("BadRequestError");
  });
});

describe("mapHttpError", () => {
  it.each([
    [400, "PROVIDER_REJECTED"],
    [404, "PROVIDER_REJECTED"],
    [413, "PROVIDER_REJECTED"],
    [401, "PROVIDER_AUTH_FAILED"],
    [403, "PROVIDER_AUTH_FAILED"],
    [429, "PROVIDER_UNAVAILABLE"],
    [500, "PROVIDER_UNAVAILABLE"],
    [502, "PROVIDER_UNAVAILABLE"],
    [503, "PROVIDER_UNAVAILABLE"],
    [302, "PROVIDER_UNAVAILABLE"],
  ])("HTTP %i → %s", (status, code) => {
    expect(mapHttpError(status, undefined).errorCode).toBe(code);
  });

  it("keeps the plugin host's own message for a network failure", () => {
    const error = mapHttpError(502, { error: "http_request failed: ECONNREFUSED" });
    expect(error.errorCode).toBe("PROVIDER_UNAVAILABLE");
    expect(error.errorMessage).toBe("NotifyNL send failed with HTTP 502: http_request failed: ECONNREFUSED");
  });
});

describe("providerMessage", () => {
  it("joins several NotifyNL errors", () => {
    expect(
      providerMessage({
        errors: [
          { error: "ValidationError", message: "email_address Not a valid email address" },
          { error: "BadRequestError", message: "Missing personalisation: name" },
        ],
      })
    ).toBe("email_address Not a valid email address; Missing personalisation: name");
  });

  it("caps the length and ignores non-JSON bodies", () => {
    expect(providerMessage({ errors: [{ message: "x".repeat(1000) }] })).toHaveLength(300);
    expect(providerMessage("<html>Bad gateway</html>")).toBeUndefined();
    expect(providerMessage({ errors: [{ error: "X" }] })).toBeUndefined();
  });
});
