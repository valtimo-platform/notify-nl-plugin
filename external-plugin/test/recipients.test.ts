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
import { parseSingleAddress } from "../src/recipients.js";

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof MailError ? e.errorCode : "OTHER";
  }
  return undefined;
}

describe("parseSingleAddress", () => {
  it("accepts a plain address and trims it", () => {
    expect(parseSingleAddress("  jane@example.nl ", "emailAddress")).toBe("jane@example.nl");
  });

  it("accepts an address in angle brackets without a name", () => {
    expect(parseSingleAddress("<jane@example.nl>", "emailAddress")).toBe("jane@example.nl");
  });

  it.each(["a@x.nl, b@y.nl", "a@x.nl; b@y.nl", "a@x.nl,"])("refuses a list %j", (value) => {
    expect(codeOf(() => parseSingleAddress(value, "emailAddress"))).toBe("UNSUPPORTED_FIELD");
  });

  it.each(["Jane <jane@example.nl>", '"Doe, Jane" <jane@example.nl>', " Jane Doe < jane@example.nl > "])(
    "drops the display name of %j",
    (value) => {
      expect(parseSingleAddress(value, "emailAddress")).toBe("jane@example.nl");
    }
  );

  it("refuses a list of named addresses", () => {
    expect(codeOf(() => parseSingleAddress('"Doe, Jane" <a@x.nl>, Bob <b@y.nl>', "emailAddress"))).toBe(
      "UNSUPPORTED_FIELD"
    );
  });

  it.each(["", "   ", "jane", "jane@", "@example.nl", "ja ne@example.nl", "<>"])("refuses invalid %j", (value) => {
    expect(codeOf(() => parseSingleAddress(value, "emailAddress"))).toBe("INVALID_PAYLOAD");
  });
});
