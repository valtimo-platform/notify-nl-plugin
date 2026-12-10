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

import { invalid, unsupported } from "./errors.js";
import type { EmailRequest } from "./notifynl.js";
import { parseSingleAddress, validateEmail } from "./recipients.js";

const COMMON_FIELDS = ["to", "cc", "bcc", "replyTo", "from", "subject", "attachments", "reference"];
const SEND_TEMPLATE_FIELDS = new Set([...COMMON_FIELDS, "templateId", "placeholders"]);
const SEND_RENDERED_FIELDS = new Set([...COMMON_FIELDS, "html", "text"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSet(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return true;
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw invalid(`${field} must be a string`);
  const text = value.trim();
  return text === "" ? undefined : text;
}

function requiredString(value: unknown, field: string): string {
  const text = optionalString(value, field);
  if (!text) throw invalid(`${field} is required`);
  return text;
}

/** NotifyNL personalisation is text per key, as the classic `Map<String, String>`. */
export function toPersonalisation(value: Record<string, unknown>, field: string): Record<string, string> {
  const personalisation: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") personalisation[key] = entry;
    else if (typeof entry === "number" || typeof entry === "boolean") personalisation[key] = String(entry);
    else if (entry === null || entry === undefined) throw invalid(`${field}.${key} has no value`);
    else throw unsupported(`lists or objects as personalisation values (${field}.${key})`);
  }
  return personalisation;
}

export function parsePersonalisation(value: unknown, field: string): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (isPlainObject(value)) return toPersonalisation(value, field);
  if (typeof value !== "string") throw invalid(`${field} must be a JSON object`);
  if (value.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw invalid(`${field} is not valid JSON`);
  }
  if (!isPlainObject(parsed)) throw invalid(`${field} must be a JSON object`);
  return toPersonalisation(parsed, field);
}

function contractRecipient(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) throw invalid("to must hold one recipient");
  if (value.length > 1) throw unsupported("more than one to recipient");
  const entry = value[0];
  if (!isPlainObject(entry) || typeof entry.email !== "string") throw invalid("to[0].email is required");
  const unknown = Object.keys(entry).find((key) => key !== "email" && key !== "name");
  if (unknown !== undefined) throw unsupported(`field to[0].${unknown}`);
  // Display name is best-effort per the contract; NotifyNL cannot carry it.
  return validateEmail(entry.email, "to[0]");
}

function withOptional(request: EmailRequest, reference?: string, replyToId?: string): EmailRequest {
  return {
    ...request,
    ...(reference ? { reference } : {}),
    ...(replyToId ? { replyToId } : {}),
  };
}

/** Checks shared by both contract operations: known fields only, and nothing NotifyNL cannot carry. */
function contractPayload(payload: unknown, fields: Set<string>): Record<string, unknown> {
  if (!isPlainObject(payload)) throw invalid("payload must be an object");
  for (const key of Object.keys(payload)) {
    if (!fields.has(key)) throw unsupported(`field ${key}`);
  }
  for (const field of ["cc", "bcc", "from", "attachments"]) {
    if (isSet(payload[field])) throw unsupported(field);
  }
  if (isSet(payload.replyTo)) {
    throw unsupported("replyTo (NotifyNL takes the id of a reply-to address configured in NotifyNL, not an address)");
  }
  return payload;
}

/** `nl.gzac.mail@1` / `send-template` payload → e-mail request. Rejects what NotifyNL cannot honour. */
export function fromSendTemplatePayload(input: unknown): EmailRequest {
  const payload = contractPayload(input, SEND_TEMPLATE_FIELDS);
  if (isSet(payload.subject)) throw unsupported("subject (the subject is part of the NotifyNL template)");
  if (payload.placeholders !== undefined && payload.placeholders !== null && !isPlainObject(payload.placeholders)) {
    throw invalid("placeholders must be an object");
  }
  return withOptional(
    {
      emailAddress: contractRecipient(payload.to),
      templateId: requiredString(payload.templateId, "templateId"),
      personalisation: toPersonalisation((payload.placeholders as Record<string, unknown>) ?? {}, "placeholders"),
    },
    optionalString(payload.reference, "reference")
  );
}

/**
 * `nl.gzac.mail@1` / `send-rendered` payload → e-mail request for the pass-through template, whose
 * subject is `((subject))` and body `((body))`. Plain text only.
 */
export function fromSendRenderedPayload(input: unknown, renderedTemplateId: string): EmailRequest {
  const payload = contractPayload(input, SEND_RENDERED_FIELDS);
  if (isSet(payload.html)) {
    throw unsupported("html (NotifyNL sends plain text only; send the message as text instead)");
  }
  const text = payload.text;
  if (text !== undefined && text !== null && typeof text !== "string") throw invalid("text must be a string");
  if (typeof text !== "string" || text.trim() === "") throw invalid("text is required");
  return withOptional(
    {
      emailAddress: contractRecipient(payload.to),
      templateId: renderedTemplateId,
      personalisation: { subject: requiredString(payload.subject, "subject"), body: text },
    },
    optionalString(payload.reference, "reference")
  );
}

/** Direct `send-email` action properties → e-mail request, mirroring the classic action. */
export function fromSendEmailProperties(properties: Record<string, unknown>): EmailRequest {
  return withOptional(
    {
      emailAddress: parseSingleAddress(requiredString(properties.emailAddress, "emailAddress"), "emailAddress"),
      templateId: requiredString(properties.templateId, "templateId"),
      personalisation: parsePersonalisation(properties.personalisation, "personalisation"),
    },
    optionalString(properties.reference, "reference"),
    optionalString(properties.replyToId, "replyToId")
  );
}
