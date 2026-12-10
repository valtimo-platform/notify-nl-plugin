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

import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { base64UrlEncode, hmacSha256, sha256, utf8Encode } from "../src/crypto.js";

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const repeat = (byte: number, length: number) => new Uint8Array(length).fill(byte);

describe("sha256", () => {
  it.each([
    ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
    ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
    [
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    ],
  ])("hashes %j", (input, expected) => {
    expect(hex(sha256(utf8Encode(input)))).toBe(expected);
  });

  it("handles every padding boundary", () => {
    for (let length = 0; length <= 130; length++) {
      const data = Uint8Array.from({ length }, (_, i) => (i * 7) & 0xff);
      expect(hex(sha256(data))).toBe(createHash("sha256").update(data).digest("hex"));
    }
  });
});

// RFC 4231 test cases 1-4, 6 and 7 (case 5 truncates the output).
describe("hmacSha256 (RFC 4231)", () => {
  it.each([
    [repeat(0x0b, 20), utf8Encode("Hi There"), "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7"],
    [utf8Encode("Jefe"), utf8Encode("what do ya want for nothing?"), "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"],
    [repeat(0xaa, 20), repeat(0xdd, 50), "773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe"],
    [
      fromHex("0102030405060708090a0b0c0d0e0f10111213141516171819"),
      repeat(0xcd, 50),
      "82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b",
    ],
    [
      repeat(0xaa, 131),
      utf8Encode("Test Using Larger Than Block-Size Key - Hash Key First"),
      "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54",
    ],
    [
      repeat(0xaa, 131),
      utf8Encode(
        "This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm."
      ),
      "9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2",
    ],
  ])("case %#", (key, data, expected) => {
    expect(hex(hmacSha256(key, data))).toBe(expected);
  });

  it("matches node:crypto for a 36-byte key", () => {
    const key = "2b3c4d5e-6f70-4182-9394-a5b6c7d8e9f0";
    const data = "header.payload";
    expect(hex(hmacSha256(utf8Encode(key), utf8Encode(data)))).toBe(createHmac("sha256", key).update(data).digest("hex"));
  });
});

describe("utf8Encode", () => {
  it.each(["", "abc", "é", "€ euro", "𝄞 clef", "mixed ä ö ü ß 中文 🙂"])("matches Buffer for %j", (text) => {
    expect(hex(utf8Encode(text))).toBe(Buffer.from(text, "utf8").toString("hex"));
  });
});

describe("base64UrlEncode", () => {
  it("matches Buffer base64url for every remainder", () => {
    for (let length = 0; length <= 10; length++) {
      const data = Uint8Array.from({ length }, (_, i) => (i * 97 + 251) & 0xff);
      expect(base64UrlEncode(data)).toBe(Buffer.from(data).toString("base64url"));
    }
  });
});
