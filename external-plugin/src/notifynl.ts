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

import { invalidConfiguration, MailError } from "./errors.js";
import { createToken } from "./jwt.js";

export interface HttpCall {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface HttpReply {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

export type HttpClient = (call: HttpCall) => HttpReply;

export interface NotifyNlConfiguration {
  notifyUrl: string;
  apiKey: string;
}

export interface EmailRequest {
  emailAddress: string;
  templateId: string;
  personalisation: Record<string, string>;
  reference?: string;
  replyToId?: string;
}

export interface SendResult {
  messageId: string | null;
}

const SEND_TIMEOUT_MS = 15_000;
const MAX_PROVIDER_MESSAGE = 300;
const HTTP_URL = /^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/i;

export function readConfiguration(configuration: Record<string, unknown>): NotifyNlConfiguration {
  const notifyUrl = configuration.notifyUrl;
  if (typeof notifyUrl !== "string" || notifyUrl.trim() === "") {
    throw invalidConfiguration("The plugin configuration has no NotifyNL URL");
  }
  if (!HTTP_URL.test(notifyUrl.trim())) {
    throw invalidConfiguration("The NotifyNL URL in the plugin configuration is not an http(s) URL");
  }
  const apiKey = configuration.apiKey;
  if (typeof apiKey !== "string" || apiKey.trim() === "") {
    throw invalidConfiguration("The plugin configuration has no NotifyNL API key");
  }
  return { notifyUrl: notifyUrl.trim(), apiKey };
}

/** Id of the NotifyNL pass-through template `send-rendered` needs. */
export function readRenderedTemplateId(configuration: Record<string, unknown>): string {
  const id = configuration.renderedTemplateId;
  if (typeof id !== "string" || id.trim() === "") {
    throw invalidConfiguration(
      "The plugin configuration has no default template ID (renderedTemplateId). Set it to a NotifyNL e-mail template with subject ((subject)) and body ((body))"
    );
  }
  return id.trim();
}

/** Appends the path to the base URL's path, dropping any query or fragment (like the classic RestClient). */
export function endpoint(notifyUrl: string, path: string): string {
  const base = notifyUrl.split(/[?#]/)[0].replace(/\/+$/, "");
  return `${base}/${path.replace(/^\/+/, "")}`;
}

/** Body of `POST /v2/notifications/email`, as the classic `EmailRequest` (empty fields left out). */
export function buildEmailBody(request: EmailRequest): Record<string, unknown> {
  return {
    email_address: request.emailAddress,
    template_id: request.templateId,
    ...(Object.keys(request.personalisation).length > 0 ? { personalisation: request.personalisation } : {}),
    ...(request.reference ? { reference: request.reference } : {}),
    ...(request.replyToId ? { email_reply_to_id: request.replyToId } : {}),
  };
}

/** NotifyNL errors are `{status_code, errors: [{error, message}]}`; the plugin host's own are `{error}`. */
export function providerMessage(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as Record<string, unknown>;
  let message: string | undefined;
  if (Array.isArray(record.errors)) {
    const messages = record.errors
      .map((e) => (typeof e === "object" && e !== null ? (e as Record<string, unknown>).message : undefined))
      .filter((m): m is string => typeof m === "string" && m.trim() !== "");
    if (messages.length > 0) message = messages.join("; ");
  }
  if (!message && typeof record.message === "string") message = record.message;
  if (!message && typeof record.error === "string") message = record.error;
  const trimmed = message?.trim();
  return trimmed ? trimmed.slice(0, MAX_PROVIDER_MESSAGE) : undefined;
}

export function mapHttpError(status: number, body: unknown): MailError {
  const detail = providerMessage(body);
  const message = `NotifyNL send failed with HTTP ${status}${detail ? `: ${detail}` : ""}`;
  if (status === 401 || status === 403) return new MailError("PROVIDER_AUTH_FAILED", message);
  if (status === 429 || status < 400 || status >= 500) return new MailError("PROVIDER_UNAVAILABLE", message);
  return new MailError("PROVIDER_REJECTED", message);
}

export function interpretSendReply(reply: HttpReply): SendResult {
  if (reply.status < 200 || reply.status >= 300) throw mapHttpError(reply.status, reply.body);
  const id = (reply.body as { id?: unknown } | null)?.id;
  return { messageId: typeof id === "string" && id !== "" ? id : null };
}

export function buildSendCall(config: NotifyNlConfiguration, request: EmailRequest, nowMs: number): HttpCall {
  return {
    method: "POST",
    url: endpoint(config.notifyUrl, "/v2/notifications/email"),
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${createToken(config.apiKey, nowMs)}`,
    },
    body: JSON.stringify(buildEmailBody(request)),
    timeoutMs: SEND_TIMEOUT_MS,
  };
}

export function sendEmail(
  http: HttpClient,
  config: NotifyNlConfiguration,
  request: EmailRequest,
  nowMs: number = Date.now()
): SendResult {
  return interpretSendReply(http(buildSendCall(config, request, nowMs)));
}
