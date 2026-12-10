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

import { base64UrlEncode, hmacSha256, utf8Encode } from "./crypto.js";
import { invalidConfiguration } from "./errors.js";

const UUID = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}";
// `{name}-{serviceId}-{secretKey}`; the name may contain hyphens, so anchor on the two trailing UUIDs.
const API_KEY = new RegExp(`^.+-(${UUID})-(${UUID})$`, "i");

export interface ApiKey {
  serviceId: string;
  secretKey: string;
}

/** Same parse as the classic plugin. Never puts the key in the error. */
export function parseApiKey(apiKey: string): ApiKey {
  const match = API_KEY.exec(apiKey.trim());
  if (!match) {
    throw invalidConfiguration(
      "Invalid API key format. A NotifyNL API key consists of a name, a service id and a secret key, separated by hyphens."
    );
  }
  // Lower case, as java.util.UUID.toString() in the classic plugin.
  return { serviceId: match[1].toLowerCase(), secretKey: match[2].toLowerCase() };
}

function encodeJson(value: unknown): string {
  return base64UrlEncode(utf8Encode(JSON.stringify(value)));
}

/** HS256 JWT `{iss: serviceId, iat}` signed with the secret key's text, as the classic plugin builds it with jjwt. */
export function createToken(apiKey: string, nowMs: number): string {
  const { serviceId, secretKey } = parseApiKey(apiKey);
  const signingInput = `${encodeJson({ alg: "HS256" })}.${encodeJson({ iss: serviceId, iat: Math.floor(nowMs / 1000) })}`;
  const signature = hmacSha256(utf8Encode(secretKey), utf8Encode(signingInput));
  return `${signingInput}.${base64UrlEncode(signature)}`;
}
