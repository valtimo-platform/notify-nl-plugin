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

import { runMailConformance, runMailProvidesCheck } from "@valtimo/plugin-contracts/testing";
import { readFileSync } from "node:fs";
import { describe } from "vitest";
import { toErrorResult } from "../src/errors.js";
import { readConfiguration, readRenderedTemplateId, sendEmail, type EmailRequest, type HttpClient } from "../src/notifynl.js";
import { fromSendRenderedPayload, fromSendTemplatePayload } from "../src/payload.js";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

const configuration = {
  notifyUrl: "https://api.notifynl.nl",
  apiKey: "test-key-26785a09-ab16-4eb0-8190-d6b7e7bdc0c8-3d844edf-8d35-48ac-975b-e847b4f122b0",
  renderedTemplateId: "f33517ff-2a88-4f6e-b855-c550268ce08a",
};

const http: HttpClient = () => ({ status: 201, headers: {}, body: { id: "740e5834-3a29-46b4-9a6f-16142fde533a" } });

function call(build: () => EmailRequest) {
  try {
    return { status: "completed" as const, result: sendEmail(http, readConfiguration(configuration), build()) };
  } catch (e) {
    return toErrorResult(e);
  }
}

describe("nl.gzac.mail@1", () => {
  runMailProvidesCheck(manifest);

  runMailConformance({
    operation: "send-rendered",
    // Plain text through the pass-through template; one recipient, no sender or attachments.
    capabilities: ["text"],
    call: (payload) => call(() => fromSendRenderedPayload(payload, readRenderedTemplateId(configuration))),
  });

  runMailConformance({
    operation: "send-template",
    // The subject belongs to the NotifyNL template; personalisation is text per key.
    capabilities: ["placeholders"],
    call: (payload) => call(() => fromSendTemplatePayload(payload)),
  });
});
