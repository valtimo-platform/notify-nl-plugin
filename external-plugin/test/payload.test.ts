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

import { describe, expect, it } from "vitest";
import { MailError } from "../src/errors.js";
import {
  fromSendEmailProperties,
  fromSendRenderedPayload,
  fromSendTemplatePayload,
  parsePersonalisation,
} from "../src/payload.js";

function errorOf(fn: () => unknown): MailError {
  try {
    fn();
  } catch (e) {
    if (e instanceof MailError) return e;
    throw e;
  }
  throw new Error("expected a MailError");
}

const base = { to: [{ email: "jane@example.nl" }], templateId: "f33517ff-2a88-4f6e-b855-c550268ce08a" };

describe("fromSendTemplatePayload", () => {
  it("maps a minimal payload", () => {
    expect(fromSendTemplatePayload(base)).toEqual({
      emailAddress: "jane@example.nl",
      templateId: base.templateId,
      personalisation: {},
    });
  });

  it("maps placeholders to personalisation and passes the reference", () => {
    expect(
      fromSendTemplatePayload({ ...base, placeholders: { name: "Jane", amount: 12.5, urgent: true }, reference: "case-42" })
    ).toEqual({
      emailAddress: "jane@example.nl",
      templateId: base.templateId,
      personalisation: { name: "Jane", amount: "12.5", urgent: "true" },
      reference: "case-42",
    });
  });

  it.each([
    ["cc", { cc: [{ email: "b@y.nl" }] }],
    ["bcc", { bcc: [{ email: "b@y.nl" }] }],
    ["from", { from: { email: "noreply@x.nl" } }],
    ["attachments", { attachments: [{ filename: "a.pdf", contentBase64: "AA==" }] }],
    ["replyTo", { replyTo: [{ email: "reply@x.nl" }] }],
    ["subject", { subject: "Hello" }],
    ["more than one to recipient", { to: [{ email: "a@x.nl" }, { email: "b@y.nl" }] }],
    ["lists or objects", { placeholders: { items: ["a", "b"] } }],
    ["field html", { html: "<p>x</p>" }],
    ["field to[0].role", { to: [{ email: "a@x.nl", role: "x" }] }],
  ])("refuses %s with UNSUPPORTED_FIELD", (field, extra) => {
    const error = errorOf(() => fromSendTemplatePayload({ ...base, ...extra }));
    expect(error.errorCode).toBe("UNSUPPORTED_FIELD");
    expect(error.errorMessage).toContain("NotifyNL does not support");
    expect(error.errorMessage).toContain(field);
  });

  it("ignores the recipient's display name", () => {
    expect(fromSendTemplatePayload({ ...base, to: [{ email: "jane@example.nl", name: "Jane Doe" }] })).toEqual({
      emailAddress: "jane@example.nl",
      templateId: base.templateId,
      personalisation: {},
    });
  });

  it("explains that replyTo needs a NotifyNL reply-to id", () => {
    expect(errorOf(() => fromSendTemplatePayload({ ...base, replyTo: [{ email: "r@x.nl" }] })).errorMessage).toContain(
      "reply-to address configured in NotifyNL"
    );
  });

  it("treats empty lists, empty strings and null as not set", () => {
    expect(
      fromSendTemplatePayload({
        ...base,
        cc: [],
        bcc: [],
        replyTo: [],
        attachments: [],
        subject: " ",
        from: null,
        reference: "",
        to: [{ email: "jane@example.nl", name: "" }],
      })
    ).toEqual({ emailAddress: "jane@example.nl", templateId: base.templateId, personalisation: {} });
  });

  it.each([
    ["not an object", "x"],
    ["missing templateId", { to: base.to }],
    ["blank templateId", { ...base, templateId: "  " }],
    ["no recipient", { ...base, to: [] }],
    ["invalid e-mail", { ...base, to: [{ email: "nope" }] }],
    ["null placeholder value", { ...base, placeholders: { name: null } }],
    ["placeholders not an object", { ...base, placeholders: "x" }],
  ])("refuses %s with INVALID_PAYLOAD", (_, payload) => {
    expect(errorOf(() => fromSendTemplatePayload(payload)).errorCode).toBe("INVALID_PAYLOAD");
  });
});

const RENDERED_TEMPLATE = "0b8c3c3e-5a1d-4f0e-9d5e-2f6a1c7b8d90";
const rendered = { to: [{ email: "jane@example.nl" }], subject: "Your request", text: "Dear Jane,\n\nThank you." };

describe("fromSendRenderedPayload", () => {
  it("maps subject and text to the pass-through template's personalisation", () => {
    expect(fromSendRenderedPayload(rendered, RENDERED_TEMPLATE)).toEqual({
      emailAddress: "jane@example.nl",
      templateId: RENDERED_TEMPLATE,
      personalisation: { subject: "Your request", body: "Dear Jane,\n\nThank you." },
    });
  });

  it("passes the reference and ignores the recipient's display name", () => {
    expect(
      fromSendRenderedPayload({ ...rendered, to: [{ email: "jane@example.nl", name: "Jane Doe" }], reference: "case-42" }, RENDERED_TEMPLATE)
    ).toEqual({
      emailAddress: "jane@example.nl",
      templateId: RENDERED_TEMPLATE,
      personalisation: { subject: "Your request", body: "Dear Jane,\n\nThank you." },
      reference: "case-42",
    });
  });

  it.each([
    ["html alone", { to: rendered.to, subject: "s", html: "<p>x</p>" }],
    ["html next to text", { ...rendered, html: "<p>x</p>" }],
  ])("refuses %s with UNSUPPORTED_FIELD and asks for text", (_, payload) => {
    const error = errorOf(() => fromSendRenderedPayload(payload, RENDERED_TEMPLATE));
    expect(error.errorCode).toBe("UNSUPPORTED_FIELD");
    expect(error.errorMessage).toContain("NotifyNL does not support html");
    expect(error.errorMessage).toContain("plain text only");
    expect(error.errorMessage).toContain("as text");
  });

  it("treats a blank html as not set", () => {
    expect(fromSendRenderedPayload({ ...rendered, html: " " }, RENDERED_TEMPLATE).personalisation.body).toBe(rendered.text);
  });

  it.each([
    ["cc", { cc: [{ email: "b@y.nl" }] }],
    ["bcc", { bcc: [{ email: "b@y.nl" }] }],
    ["from", { from: { email: "noreply@x.nl" } }],
    ["attachments", { attachments: [{ filename: "a.pdf", contentBase64: "AA==" }] }],
    ["replyTo", { replyTo: [{ email: "reply@x.nl" }] }],
    ["more than one to recipient", { to: [{ email: "a@x.nl" }, { email: "b@y.nl" }] }],
    ["field templateId", { templateId: "t" }],
  ])("refuses %s with UNSUPPORTED_FIELD, as send-template does", (field, extra) => {
    const error = errorOf(() => fromSendRenderedPayload({ ...rendered, ...extra }, RENDERED_TEMPLATE));
    expect(error.errorCode).toBe("UNSUPPORTED_FIELD");
    expect(error.errorMessage).toContain(field);
  });

  it.each([
    ["not an object", "x"],
    ["missing text", { to: rendered.to, subject: "s" }],
    ["blank text", { ...rendered, text: "  " }],
    ["non-string text", { ...rendered, text: 5 }],
    ["missing subject", { to: rendered.to, text: "t" }],
    ["invalid e-mail", { ...rendered, to: [{ email: "nope" }] }],
  ])("refuses %s with INVALID_PAYLOAD", (_, payload) => {
    expect(errorOf(() => fromSendRenderedPayload(payload, RENDERED_TEMPLATE)).errorCode).toBe("INVALID_PAYLOAD");
  });
});

describe("fromSendEmailProperties", () => {
  it("maps every classic property", () => {
    expect(
      fromSendEmailProperties({
        emailAddress: " jane@example.nl ",
        templateId: "tpl",
        personalisation: '{"name": "Jane", "count": 3}',
        reference: "ref-1",
        replyToId: "8e222534-7f05-4972-86e3-17c5d9f894e2",
      })
    ).toEqual({
      emailAddress: "jane@example.nl",
      templateId: "tpl",
      personalisation: { name: "Jane", count: "3" },
      reference: "ref-1",
      replyToId: "8e222534-7f05-4972-86e3-17c5d9f894e2",
    });
  });

  it("accepts a personalisation object resolved from a process variable", () => {
    expect(fromSendEmailProperties({ emailAddress: "a@x.nl", templateId: "t", personalisation: { a: "b" } }).personalisation).toEqual({
      a: "b",
    });
  });

  it("leaves out empty optional properties", () => {
    expect(
      fromSendEmailProperties({ emailAddress: "a@x.nl", templateId: "t", personalisation: "", reference: "", replyToId: " " })
    ).toEqual({ emailAddress: "a@x.nl", templateId: "t", personalisation: {} });
  });

  it("accepts a display name and sends only the address", () => {
    expect(fromSendEmailProperties({ emailAddress: "Jane Doe <jane@example.nl>", templateId: "t" }).emailAddress).toBe(
      "jane@example.nl"
    );
  });

  it("refuses more than one address", () => {
    expect(errorOf(() => fromSendEmailProperties({ emailAddress: "a@x.nl, b@y.nl", templateId: "t" })).errorCode).toBe(
      "UNSUPPORTED_FIELD"
    );
  });

  it.each([
    ["missing emailAddress", { templateId: "t" }],
    ["missing templateId", { emailAddress: "a@x.nl" }],
    ["non-string reference", { emailAddress: "a@x.nl", templateId: "t", reference: 5 }],
  ])("refuses %s with INVALID_PAYLOAD", (_, properties) => {
    expect(errorOf(() => fromSendEmailProperties(properties)).errorCode).toBe("INVALID_PAYLOAD");
  });
});

describe("parsePersonalisation", () => {
  it.each([
    ["{not json", "is not valid JSON"],
    ["[1, 2]", "must be a JSON object"],
    ['"text"', "must be a JSON object"],
  ])("refuses %j with a clear INVALID_PAYLOAD", (value, message) => {
    const error = errorOf(() => parsePersonalisation(value, "personalisation"));
    expect(error.errorCode).toBe("INVALID_PAYLOAD");
    expect(error.errorMessage).toBe(`personalisation ${message}`);
  });

  it("returns an empty object for nothing", () => {
    expect(parsePersonalisation(undefined, "p")).toEqual({});
    expect(parsePersonalisation("   ", "p")).toEqual({});
  });

  it("refuses nested objects as UNSUPPORTED_FIELD", () => {
    expect(errorOf(() => parsePersonalisation('{"a": {"b": 1}}', "personalisation")).errorCode).toBe("UNSUPPORTED_FIELD");
  });
});
