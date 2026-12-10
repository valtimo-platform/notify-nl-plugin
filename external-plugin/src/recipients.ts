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

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+$/;

export function validateEmail(value: string, field: string): string {
  const email = value.trim();
  if (!EMAIL.test(email)) throw invalid(`${field} has an invalid e-mail address`);
  return email;
}

/**
 * One address, as the classic `emailAddress`. A display name (`Jane <a@x.nl>`) is accepted and
 * dropped: NotifyNL has no recipient name. A list is refused.
 */
export function parseSingleAddress(value: string, field: string): string {
  const text = value.trim();
  if (text === "") throw invalid(`${field} is required`);
  if (/[,;]/.test(text.replace(/"[^"]*"/g, ""))) throw unsupported(`more than one recipient (${field})`);
  const angle = /^(.*)<([^<>]*)>$/.exec(text);
  if (!angle) return validateEmail(text, field);
  return validateEmail(angle[2], field);
}
