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

import type { ActionInput, ContractCallInput } from "@valtimo/plugin-sdk";
import { action, httpRequest, log, onContractCall } from "@valtimo/plugin-sdk";
import { MailError, toErrorResult } from "./errors.js";
import { readConfiguration, readRenderedTemplateId, sendEmail, type EmailRequest, type HttpClient, type SendResult } from "./notifynl.js";
import { fromSendEmailProperties, fromSendRenderedPayload, fromSendTemplatePayload } from "./payload.js";

const http: HttpClient = (call) => httpRequest.request(call);

function send(
  configurationId: string,
  configuration: Record<string, unknown>,
  reference: unknown,
  build: () => EmailRequest
): { ok: true; result: SendResult } | { ok: false; error: ReturnType<typeof toErrorResult> } {
  try {
    const request = build();
    const result = sendEmail(http, readConfiguration(configuration), request);
    log.info("NotifyNL e-mail sent", {
      configurationId,
      templateId: request.templateId,
      reference,
      messageId: result.messageId,
    });
    return { ok: true, result };
  } catch (e) {
    const error = toErrorResult(e);
    const level = e instanceof MailError ? "warn" : "error";
    log[level]("NotifyNL e-mail not sent", {
      configurationId,
      reference,
      errorCode: error.errorCode,
      errorMessage: error.errorMessage,
    });
    return { ok: false, error };
  }
}

onContractCall("nl.gzac.mail@1", "send-template", (input: ContractCallInput) => {
  const reference = (input.payload as { reference?: unknown } | null)?.reference;
  const outcome = send(input.configurationId, input.configuration, reference, () =>
    fromSendTemplatePayload(input.payload)
  );
  return outcome.ok ? { status: "completed", result: outcome.result } : outcome.error;
});

onContractCall("nl.gzac.mail@1", "send-rendered", (input: ContractCallInput) => {
  const reference = (input.payload as { reference?: unknown } | null)?.reference;
  const outcome = send(input.configurationId, input.configuration, reference, () =>
    fromSendRenderedPayload(input.payload, readRenderedTemplateId(input.configuration))
  );
  return outcome.ok ? { status: "completed", result: outcome.result } : outcome.error;
});

action("send-email", (input: ActionInput) => {
  const outcome = send(input.configurationId, input.configuration, input.properties.reference, () =>
    fromSendEmailProperties(input.properties)
  );
  return outcome.ok ? { status: "completed", result: outcome.result } : outcome.error;
});
