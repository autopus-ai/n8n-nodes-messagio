import { createHash } from "node:crypto";
import { InputError } from "./validate";

// Local checks for the CRM ingest items, mirroring contracts/v1/crm-ingest.schema.json so an
// obviously malformed item fails inside the workflow instead of spending a request. The server
// stays authoritative for every limit and for consent, identity and quota decisions.

const eventNamePattern = /^[a-z][a-z0-9_.:]{0,63}$/;
const eventIdPattern = /^[!-~]{1,128}$/;
const anonymousIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const userIdPattern = /^[^\u0000-\u001f\u007f]{1,128}$/u;
const timestampPattern = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?Z$/;
const traitKeyPattern = /^[a-z][a-z0-9_]{0,39}$/;
const reservedTraits = new Set(["email", "name", "external_id"]);
const encoder = new TextEncoder();

function fail(field: string, message: string): never {
  throw new InputError(field, message);
}
const present = (value: unknown) => value !== undefined && value !== null && value !== "";

export interface NodeIdentity {
  id?: unknown;
  name?: unknown;
}

// nodeKey names the node inside the derived id, so two event nodes in one workflow never
// derive the same id for the same execution and item. The node id is stable across renames;
// a node without a usable id falls back to a short digest of its name.
export function nodeKey(node: NodeIdentity | undefined): string | undefined {
  if (typeof node?.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(node.id)) return node.id;
  if (typeof node?.name === "string" && node.name !== "")
    return createHash("sha256").update(node.name, "utf8").digest("hex").slice(0, 12);
  return undefined;
}

// eventId keeps the caller's id; otherwise it derives n8n-<execution>-<node>-<item> so
// re-running the same execution step resends the same event and is counted as a duplicate.
export function eventId(override: unknown, executionId: unknown, itemIndex: number, node?: NodeIdentity): string {
  if (present(override)) {
    if (typeof override !== "string" || !eventIdPattern.test(override))
      fail("eventId", "event id must be 1-128 visible ASCII characters");
    return override;
  }
  if (typeof executionId !== "string" || !/^[A-Za-z0-9_-]{1,96}$/.test(executionId))
    fail("eventId", "no execution id is available; set an explicit event id");
  const key = nodeKey(node);
  if (key === undefined) fail("eventId", "no node identity is available; set an explicit event id");
  const derived = `n8n-${executionId}-${key}-${itemIndex}`;
  if (derived.length > 128) fail("eventId", "the derived event id is over 128 characters; set an explicit event id");
  return derived;
}

// A derived id is only a dedup key if a resend repeats the same body, and the server refuses
// the same id with a different body as event_id_conflict. n8n does not expose the execution
// start time to a node, so "now" would differ on every retry: a derived id therefore requires
// the caller to map the source timestamp.
export function requireStableTimestamp(override: unknown, timestamp: unknown): void {
  if (!present(override) && !present(timestamp))
    fail("timestamp", "set Timestamp (map the source event time) when Event ID is empty, so a retry resends the same event");
}

function jsonObject(field: string, value: unknown): Record<string, unknown> | undefined {
  if (!present(value)) return;
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      fail(field, `${field} must be a JSON object`);
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) fail(field, `${field} must be a JSON object`);
  const entries = Object.entries(parsed as Record<string, unknown>);
  return entries.length === 0 ? undefined : (parsed as Record<string, unknown>);
}

export interface IdentityInput {
  userId?: unknown;
  anonymousId?: unknown;
  timestamp?: unknown;
}

// identity writes the shared members: at least one identity, then the timestamp (now when empty).
function identity(input: IdentityInput, now: Date): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (present(input.anonymousId)) {
    if (typeof input.anonymousId !== "string" || !anonymousIdPattern.test(input.anonymousId))
      fail("anonymousId", "anonymous id must be a lowercase UUIDv4");
    out.anonymous_id = input.anonymousId;
  }
  if (present(input.userId)) {
    if (typeof input.userId !== "string" || !userIdPattern.test(input.userId))
      fail("userId", "user id must be 1-128 characters without control characters");
    out.user_id = input.userId;
  }
  if (!out.anonymous_id && !out.user_id) fail("userId", "set a user id or an anonymous id");
  if (present(input.timestamp)) {
    const value = input.timestamp;
    if (typeof value !== "string" || !timestampPattern.test(value) || Number.isNaN(Date.parse(value)))
      fail("timestamp", "timestamp must be a UTC instant such as 2026-10-04T09:00:00.000Z");
    out.timestamp = value;
  } else out.timestamp = now.toISOString();
  return out;
}

export interface TrackInput extends IdentityInput {
  event: unknown;
  properties?: unknown;
}

export function buildTrack(id: string, input: TrackInput, now: Date): Record<string, unknown> {
  const name = input.event;
  if (typeof name !== "string" || !eventNamePattern.test(name) || /[0-9]{6}/.test(name))
    fail("event", "event name must match ^[a-z][a-z0-9_.:]{0,63}$ without six digits in a row");
  const body: Record<string, unknown> = { type: "track", event_id: id, event: name, ...identity(input, now) };
  const properties = jsonObject("properties", input.properties);
  if (properties) {
    if (Object.keys(properties).length > 64 || encoder.encode(JSON.stringify(properties)).length > 8192)
      fail("properties", "properties allow at most 64 keys and 8192 bytes");
    body.properties = properties;
  }
  return body;
}

export interface IdentifyInput extends IdentityInput {
  traits?: unknown;
  consentAnalytics?: unknown;
  consentMarketing?: unknown;
}

export function buildIdentify(id: string, input: IdentifyInput, now: Date): Record<string, unknown> {
  const body: Record<string, unknown> = { type: "identify", event_id: id, ...identity(input, now) };
  const traits = jsonObject("traits", input.traits);
  if (traits) {
    for (const [key, value] of Object.entries(traits)) {
      if (reservedTraits.has(key)) fail("traits", `trait ${key} is reserved`);
      const scalar = value === null || ["string", "number", "boolean"].includes(typeof value);
      if (!traitKeyPattern.test(key) || !scalar) fail("traits", `trait ${key} must be a lowercase key with a scalar value`);
    }
    body.traits = traits;
  }
  const consent: Record<string, string> = {};
  for (const [key, value] of [["analytics", input.consentAnalytics], ["marketing", input.consentMarketing]] as const) {
    if (!present(value)) continue;
    if (value !== "GRANTED" && value !== "DENIED") fail("consent", `${key} consent must be GRANTED or DENIED`);
    consent[key] = value;
  }
  if (Object.keys(consent).length) body.consent = consent;
  return body;
}
