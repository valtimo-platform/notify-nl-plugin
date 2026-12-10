# NotifyNL external plugin

A Valtimo [external plugin](https://docs.valtimo.nl/configuration-guides/plugins/external-plugins)
(WebAssembly) that sends e-mail through NotifyNL, as the classic `notify-nl` plugin in this
repository does. It provides the shared mail contract `nl.gzac.mail@1` (`send-rendered` and
`send-template`), so a building block can send mail through a generic mail facade without knowing
the provider, and it has its own `send-email` action for direct use in a process.

- Plugin id: `ritense.notify-nl`
- Version: `0.1.0`, requires GZAC `13.56.0` or later
- Permissions: `http_request` (only to the configured NotifyNL URL) and `log`

## Build, test, pack

```bash
npm install
npm test              # vitest unit tests
npm run build:pack    # -> dist/ritense.notify-nl-0.1.0.zip
```

`npm test` also runs the `nl.gzac.mail@1` conformance kit of `@valtimo/plugin-contracts` against
both operations. `npm run sync-provides` rewrites `provides` in `manifest.json` from that package.
The contract is owned by the mail proxy plugin repository (`mail-plugin`). Until the package is
published, `npm install` expects that repository next to this one, with the tarball built there by
`npm run pack:contract`.

Upload the zip through **Admin > Plugins > Upload plugin**. The first build downloads the Wasm
toolchain; later builds take seconds.

`src/plugin.ts` only wires handlers. The logic lives in plain modules that vitest tests in Node:
`payload.ts` (contract payload and action input validation), `recipients.ts`, `jwt.ts` (API key
parsing and the token), `crypto.ts` (SHA-256, HMAC-SHA256, base64url) and `notifynl.ts`
(request, response and error mapping).

## Configuration

| Property | Required | Description |
|---|---|---|
| `notifyUrl` | yes | Base URL of the NotifyNL API, e.g. `https://api.notifynl.nl`. Its origin becomes the plugin's only egress target. |
| `apiKey` | yes (secret) | The NotifyNL API key: `{name}-{serviceId}-{secretKey}`. Stored encrypted. |
| `renderedTemplateId` | no | Id of the pass-through e-mail template in NotifyNL. Needed for `send-rendered` only; see below. |

## Authentication

As the classic plugin: every request carries `Authorization: Bearer <JWT>`. The JWT is HS256 with
header `{"alg":"HS256"}` and claims `{"iss": serviceId, "iat": <now in seconds>}`, signed with the
UTF-8 text of the secret key. The key is split on its two trailing UUIDs, so the name may contain
hyphens; both UUIDs are lower-cased. The sandbox has no crypto API, so `crypto.ts` implements
SHA-256 and HMAC itself; the tests check it against RFC 4231 and `node:crypto`. The key never
appears in errors or logs.

## Action `send-email`

`POST {notifyUrl}/v2/notifications/email` with `email_address`, `template_id`, and, when set,
`personalisation`, `reference` and `email_reply_to_id`.

| Property | Required | Description |
|---|---|---|
| `emailAddress` | yes | One e-mail address: `jane@example.nl` or `Jane Doe <jane@example.nl>`. A name is dropped, as NotifyNL has no recipient name |
| `templateId` | yes | NotifyNL template id |
| `personalisation` | no | A JSON object as text, or a value such as `pv:personalisation` that resolves to an object (or to JSON text). Values must be text, numbers or booleans; numbers and booleans are sent as text |
| `reference` | no | Sent as NotifyNL `reference` |
| `replyToId` | no | Sent as `email_reply_to_id`: the id of a reply-to address set up in NotifyNL |

Output: `messageId`, the NotifyNL notification id. Errors fail the service task with an incident
carrying the error code below.

## Contract `nl.gzac.mail@1`

Provides `send-rendered` and `send-template`. NotifyNL only sends its own templates, so
`send-rendered` goes through one pass-through template.

### `send-rendered`: pass-through template, plain text only

Create one e-mail template in NotifyNL for the service:

- Subject: `((subject))`
- Message: `((body))`

and put its template id in `renderedTemplateId`. The plugin sends that template with personalisation
`{ "subject": <subject>, "body": <text> }`. Without `renderedTemplateId` every `send-rendered` call
fails with `INVALID_CONFIGURATION`.

NotifyNL e-mail is plain text with NotifyNL's own layout; there is no way to send HTML.

| Field | Handling |
|---|---|
| `text` | Required. Sent as the `body` placeholder |
| `html` | `UNSUPPORTED_FIELD`, also next to `text`: NotifyNL sends plain text only, so the requester must send `text`. A blank `html` counts as not set |
| `subject` | Sent as the `subject` placeholder |
| `to`, `reference`, `cc`, `bcc`, `replyTo`, `from`, `attachments` | As for `send-template` below |

Formatting of the text: GOV.UK Notify escapes HTML in placeholder values, so tags show up as text.
In upstream GOV.UK Notify (`notifications-utils`), placeholders are filled in *before* the template
is formatted, so Notify's formatting markup inside `text` may still take effect: `#` headings, `*`
or `-` bullets, `^` inset text, `---` lines, and URLs that become links. NotifyNL is a fork, so
confirm this on NotifyNL. If it applies, a body whose lines start with these characters can look
different from the plain text the requester sent.

### `send-template`

| Field | Handling |
|---|---|
| `to` | Exactly one recipient, otherwise `UNSUPPORTED_FIELD`. A `name` is ignored (display names are best-effort in the contract; NotifyNL has none) |
| `templateId` | NotifyNL `template_id` |
| `placeholders` | NotifyNL `personalisation`, same value rules as the action |
| `reference` | NotifyNL `reference`, and logged |
| `subject` | `UNSUPPORTED_FIELD`: the subject is part of the NotifyNL template |
| `replyTo` | `UNSUPPORTED_FIELD`: NotifyNL takes the id of a reply-to address configured in NotifyNL (`email_reply_to_id`), not an address. Use the direct action's `replyToId` |
| `cc`, `bcc`, `from`, `attachments` | `UNSUPPORTED_FIELD` |

Empty lists and blank strings count as not set. `messageId` is the NotifyNL notification id.

Error codes, for the action and the contract: `UNSUPPORTED_FIELD`, `INVALID_PAYLOAD` (bad input,
including invalid personalisation JSON), `INVALID_CONFIGURATION` (missing or malformed API key,
missing or non-http(s) NotifyNL URL, missing `renderedTemplateId` for `send-rendered`), `PROVIDER_AUTH_FAILED` (HTTP 401/403 from NotifyNL),
`PROVIDER_REJECTED` (other 4xx, with NotifyNL's error message),
`PROVIDER_UNAVAILABLE` (429, 5xx, timeout, network). Recipients, personalisation (so also the
subject and body of `send-rendered`) and the API key are never logged.

## Differences from the classic plugin

- **E-mail only.** `send-sms`, `send-letter`, `get-template`, `get-all-templates` and
  `get-message` are not ported yet.
- **No `result` process variable.** The classic action writes the flattened NotifyNL response as
  a list to `result`. This action returns `messageId` only; map it with the process link's output
  mapping.
- **Personalisation is one value.** The classic action resolves the property to a map of text
  values. Here it is a JSON object as text, or one expression that resolves to an object. Lists and
  nested objects are refused with `UNSUPPORTED_FIELD`, `null` values with `INVALID_PAYLOAD`.
- **Stricter recipient.** A list of addresses is refused instead of being passed to NotifyNL; a
  display name is dropped and only the address is sent.
- **Errors carry codes.** The classic plugin fails with Spring's HTTP exception; this one returns
  the codes above with NotifyNL's error message.
- No attachments: NotifyNL file personalisation is not supported, and the contract payload is
  capped at 256 KiB.
