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

export type MailErrorCode =
  | "UNSUPPORTED_FIELD"
  | "INVALID_PAYLOAD"
  | "INVALID_CONFIGURATION"
  | "PROVIDER_AUTH_FAILED"
  | "PROVIDER_REJECTED"
  | "PROVIDER_UNAVAILABLE";

export class MailError extends Error {
  constructor(
    readonly errorCode: MailErrorCode,
    readonly errorMessage: string
  ) {
    super(`${errorCode}: ${errorMessage}`);
    this.name = "MailError";
  }
}

export function unsupported(field: string): MailError {
  return new MailError("UNSUPPORTED_FIELD", `NotifyNL does not support ${field}`);
}

export function invalid(message: string): MailError {
  return new MailError("INVALID_PAYLOAD", message);
}

export function invalidConfiguration(message: string): MailError {
  return new MailError("INVALID_CONFIGURATION", message);
}

export interface ErrorResult {
  status: "error";
  errorCode: string;
  errorMessage: string;
}

export function toErrorResult(error: unknown): ErrorResult {
  if (error instanceof MailError) {
    return { status: "error", errorCode: error.errorCode, errorMessage: error.errorMessage };
  }
  return {
    status: "error",
    errorCode: "PROVIDER_UNAVAILABLE",
    errorMessage: `Unexpected error: ${error instanceof Error ? error.message : String(error)}`,
  };
}
