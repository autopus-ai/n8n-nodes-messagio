// Local input checks mirror contracts/v1/message-composition.schema.json and
// message-search.schema.json so an obviously malformed item fails inside the workflow
// instead of spending a request. The server stays authoritative for encoding, policy,
// balance and consent: passing these checks is not a promise of acceptance.

export class InputError extends Error {
  constructor(readonly field: string, message: string) {
    super(message);
    this.name = "InputError";
  }
}

const encoder = new TextEncoder();
function bytes(value: string): number {
  return encoder.encode(value).length;
}
function fail(field: string, message: string): never {
  throw new InputError(field, message);
}

export const classifications = ["TRANSACTIONAL", "ADVERTISEMENT"] as const;
export const modes = ["NORMAL", "TEST"] as const;
export const requestedTypes = ["SMS", "LMS", "MMS", "AUTO"] as const;
export const adComposes = ["auto", "manual"] as const;
export const nightPolicies = ["defer", "refuse", "allow"] as const;
export const states = [
  "accepted",
  "dispatching",
  "provider_accepted",
  "sent",
  "delivered",
  "failed",
  "delivery_unknown",
] as const;
export const channels = ["SMS", "LMS", "MMS", "ALIMTALK", "FRIENDTALK", "RCS", "NAVERTALK"] as const;

const recipientPattern = /^\+[1-9][0-9]{7,14}$/;
const visiblePattern = /^[!-~]+$/;
const tokenPattern = /^[A-Za-z0-9_-]{1,128}$/;
const variablePattern = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const utcPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{0,5}[1-9])?Z$/;

function oneOf<T extends string>(field: string, value: unknown, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T))
    fail(field, `${field} must be one of ${allowed.join(", ")}`);
  return value as T;
}
function text(field: string, value: unknown, min: number, maxBytes: number): string {
  if (typeof value !== "string" || value.length < min || bytes(value) > maxBytes)
    fail(field, `${field} must be ${min}-${maxBytes} UTF-8 bytes`);
  return value;
}

export interface CompositionInput {
  senderId: unknown;
  recipient: unknown;
  classification: unknown;
  mode: unknown;
  requestedType: unknown;
  body: unknown;
  title?: unknown;
  variables?: unknown;
  mediaAssetId?: unknown;
  adCompose?: unknown;
  adSenderName?: unknown;
  nightPolicy?: unknown;
}

// buildComposition produces the single-recipient composition body exactly as the
// contract names it. Optional fields are omitted when empty rather than sent as "" or
// null, because the server refuses an empty title, an empty variables map stays
// meaningless and SMS/LMS forbid any media member at all.
export function buildComposition(input: CompositionInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    sender_id: text("senderId", input.senderId, 1, 128),
    recipient: input.recipient,
    classification: oneOf("classification", input.classification, classifications),
    mode: oneOf("mode", input.mode, modes),
    requested_type: oneOf("requestedType", input.requestedType, requestedTypes),
    body: text("body", input.body, 1, 2000),
  };
  if (typeof input.recipient !== "string" || !recipientPattern.test(input.recipient))
    fail("recipient", "recipient must be E.164, for example +821012345678");
  if (input.title !== undefined && input.title !== "")
    out.title = text("title", input.title, 1, 64);
  const variables = buildVariables(input.variables);
  if (variables) out.variables = variables;
  if (input.mediaAssetId !== undefined && input.mediaAssetId !== "") {
    if (out.requested_type !== "MMS" && out.requested_type !== "AUTO")
      fail("mediaAssetId", "media is allowed only with requested type MMS or AUTO");
    out.media = [{ asset_id: text("mediaAssetId", input.mediaAssetId, 1, 128) }];
  } else if (out.requested_type === "MMS") {
    fail("mediaAssetId", "requested type MMS requires one media asset id");
  }
  advertising(out, input);
  return out;
}

const given = (value: unknown) => value !== undefined && value !== null && value !== "";

// advertising adds the three advertisement-only members. The server refuses any of them on a
// TRANSACTIONAL composition (validation_failed), so that is refused here before a request is
// spent. An empty field is omitted and the server's default applies. The sender name is held
// to the contract's shape (1-20 characters, at most 60 UTF-8 bytes, one line, no control
// character); its URL and phone-number rule is the server's, answered ad_sender_name_invalid.
function advertising(out: Record<string, unknown>, input: CompositionInput): void {
  const fields = [["adCompose", input.adCompose], ["adSenderName", input.adSenderName], ["nightPolicy", input.nightPolicy]] as const;
  for (const [field, value] of fields)
    if (given(value) && out.classification !== "ADVERTISEMENT")
      fail(field, `${field} is allowed only with classification ADVERTISEMENT`);
  if (given(input.adCompose)) out.ad_compose = oneOf("adCompose", input.adCompose, adComposes);
  if (given(input.adSenderName)) {
    const name = input.adSenderName;
    if (typeof name !== "string" || [...name].length > 20 || bytes(name) > 60 || /[\p{Cc}\u2028\u2029]/u.test(name))
      fail("adSenderName", "adSenderName must be 1-20 characters on one line, at most 60 UTF-8 bytes");
    out.ad_sender_name = name;
  }
  if (given(input.nightPolicy)) out.night_policy = oneOf("nightPolicy", input.nightPolicy, nightPolicies);
}

function buildVariables(value: unknown): Record<string, string> | undefined {
  if (value === undefined || value === null || value === "") return;
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      fail("variables", "variables must be a JSON object of string values");
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    fail("variables", "variables must be a JSON object of string values");
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0) return;
  if (entries.length > 16) fail("variables", "at most 16 variables are allowed");
  for (const [name, item] of entries) {
    if (!variablePattern.test(name)) fail("variables", `invalid variable name ${name}`);
    text("variables", item, 0, 512);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

// idempotencyKey keeps the caller's explicit key when one is given. Otherwise it derives
// a key from the execution and item so a re-run of the same execution step replays rather
// than duplicates. A workflow retried as a new execution gets a new key, which is why the
// README recommends mapping a business key (an order id) for anything that matters.
export function idempotencyKey(override: unknown, executionId: unknown, itemIndex: number): string {
  if (typeof override === "string" && override !== "") {
    if (override.length > 128 || !visiblePattern.test(override))
      fail("idempotencyKey", "idempotency key must be 1-128 visible ASCII characters");
    return override;
  }
  if (typeof executionId !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(executionId))
    fail("idempotencyKey", "no execution id is available; set an explicit idempotency key");
  return `n8n-${executionId}-${itemIndex}`;
}

export function messageId(value: unknown): string {
  if (typeof value !== "string" || value.length > 128 || !visiblePattern.test(value) || /[\\/?#%]/.test(value))
    fail("messageId", "message id must be 1-128 visible characters without path separators");
  return encodeURIComponent(value);
}

export interface SearchInput {
  from: unknown;
  to: unknown;
  status?: unknown;
  type?: unknown;
  senderId?: unknown;
  recipient?: unknown;
  groupId?: unknown;
  bodyContains?: unknown;
  limit?: unknown;
  afterId?: unknown;
}

function instant(field: string, value: unknown): number {
  if (typeof value !== "string" || !utcPattern.test(value) || Number.isNaN(Date.parse(value)))
    fail(field, `${field} must be a canonical UTC instant such as 2026-09-01T00:00:00Z`);
  return Date.parse(value);
}

// buildSearchQuery keeps the instants as the caller typed them: re-serialising through
// Date would drop sub-millisecond digits the contract allows.
export function buildSearchQuery(input: SearchInput): Record<string, string | number> {
  const from = instant("from", input.from);
  const to = instant("to", input.to);
  if (!(from < to) || to - from > 31 * 24 * 3600 * 1000)
    fail("to", "the interval must be positive and at most 31 days");
  const qs: Record<string, string | number> = { from: input.from as string, to: input.to as string };
  const set = (key: string, value: unknown) => {
    if (value !== undefined && value !== "") qs[key] = value as string | number;
  };
  if (input.status) set("status", oneOf("status", input.status, states));
  if (input.type) set("type", oneOf("type", input.type, channels));
  for (const [key, value] of [["sender_id", input.senderId], ["group_id", input.groupId]] as const)
    if (value !== undefined && value !== "" && (typeof value !== "string" || !tokenPattern.test(value)))
      fail(key, `${key} must be an opaque identifier`);
  set("sender_id", input.senderId);
  set("group_id", input.groupId);
  if (input.recipient !== undefined && input.recipient !== "") {
    if (typeof input.recipient !== "string" || !recipientPattern.test(input.recipient))
      fail("recipient", "recipient must be E.164");
    set("recipient", input.recipient);
  }
  if (input.bodyContains !== undefined && input.bodyContains !== "") {
    const value = input.bodyContains;
    if (typeof value !== "string" || value.length < 2 || value.length > 100)
      fail("bodyContains", "body search must be 2-100 characters");
    set("body_contains", value);
  }
  set("limit", pageLimit(input.limit));
  if (input.afterId !== undefined && input.afterId !== "")
    set("after_id", text("afterId", input.afterId, 1, 128));
  return qs;
}

export function pageLimit(value: unknown): number | undefined {
  if (value === undefined || value === "") return;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 100)
    fail("limit", "limit must be an integer from 1 to 100");
  return value as number;
}

// origin accepts only a bare https origin (http is tolerated for loopback testing) so a
// path or query typed into the credential cannot redirect requests elsewhere.
export function origin(field: string, value: unknown): string {
  let url: URL;
  try {
    url = new URL(String(value));
  } catch {
    fail(field, `${field} must be an absolute URL`);
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
    !(url.protocol === "https:" || (url.protocol === "http:" && loopback))
  )
    fail(field, `${field} must be a bare https origin`);
  return url.origin;
}
