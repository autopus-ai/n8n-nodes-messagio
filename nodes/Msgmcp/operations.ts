import type { PlannedRequest } from "./transport";
import { buildComposition, buildSearchQuery, idempotencyKey, InputError, messageId, pageLimit } from "./validate";
import { buildIdentify, buildTrack, eventId, requireStableTimestamp } from "./validate-events";
import type { NodeIdentity } from "./validate-events";

// Param reads one node parameter for the current item; the default mirrors
// IExecuteFunctions.getNodeParameter so optional collections can be absent.
export type Param = (name: string, fallback?: unknown) => unknown;

function composition(param: Param): Record<string, unknown> {
  const extra = (param("additionalFields", {}) ?? {}) as Record<string, unknown>;
  return buildComposition({
    senderId: param("senderId"),
    recipient: param("recipient"),
    classification: param("classification"),
    mode: param("mode"),
    requestedType: param("requestedType"),
    body: param("body"),
    title: extra.title,
    variables: extra.variables,
    mediaAssetId: extra.mediaAssetId,
    adCompose: extra.adCompose,
    adSenderName: extra.adSenderName,
    nightPolicy: extra.nightPolicy,
  });
}

// plan maps one resource/operation pair to exactly one contract route. Every path here is
// checked against the contract route inventories by test/contract.test.mjs.
export function plan(
  resource: string,
  operation: string,
  param: Param,
  executionId: unknown,
  itemIndex: number,
  now: Date = new Date(),
  node?: NodeIdentity,
): PlannedRequest {
  const key = `${resource}:${operation}`;
  switch (key) {
    case "message:preview":
      return { target: "composition", method: "POST", path: "/v1/messages/preview", body: composition(param) };
    case "message:send":
      return {
        target: "composition",
        method: "POST",
        path: "/v1/messages",
        body: composition(param),
        idempotencyKey: idempotencyKey(param("idempotencyKey", ""), executionId, itemIndex),
      };
    case "message:get":
      return { target: "composition", method: "GET", path: "/v1/messages/" + messageId(param("messageId")) };
    case "messages:search": {
      const filters = (param("filters", {}) ?? {}) as Record<string, unknown>;
      return {
        target: "composition",
        method: "GET",
        path: "/v1/messages/search",
        qs: buildSearchQuery({
          from: param("from"),
          to: param("to"),
          status: filters.status,
          type: filters.type,
          senderId: filters.senderId,
          recipient: filters.recipient,
          groupId: filters.groupId,
          bodyContains: filters.bodyContains,
          limit: param("limit", 50),
          afterId: param("afterId", ""),
        }),
      };
    }
    case "sender:list": {
      const qs: Record<string, string | number> = {};
      const limit = pageLimit(param("limit", 50));
      if (limit !== undefined) qs.limit = limit;
      const cursor = param("cursor", "");
      if (typeof cursor === "string" && cursor !== "") {
        if (cursor.length > 256) throw new InputError("cursor", "cursor is at most 256 characters");
        qs.cursor = cursor;
      }
      return { target: "public", method: "GET", path: "/v1/senders", qs };
    }
    case "wallet:balance":
      return { target: "public", method: "GET", path: "/v1/wallet/balance" };
    // Customer events go to the CRM ingest routes with the separate event credential. The
    // server deduplicates on event_id, so the id plays the role an idempotency key plays above.
    case "customerEvent:track":
    case "customerEvent:identify": {
      const id = eventId(param("eventId", ""), executionId, itemIndex, node);
      requireStableTimestamp(param("eventId", ""), param("timestamp", ""));
      const identity = { userId: param("userId", ""), anonymousId: param("anonymousId", ""), timestamp: param("timestamp", "") };
      const body =
        operation === "track"
          ? buildTrack(id, { ...identity, event: param("event"), properties: param("properties", "") }, now)
          : buildIdentify(
              id,
              {
                ...identity,
                traits: param("traits", ""),
                consentAnalytics: param("consentAnalytics", ""),
                consentMarketing: param("consentMarketing", ""),
              },
              now,
            );
      return { target: "ingest", method: "POST", path: "/v1/" + operation, body: { ...body, sent_at: now.toISOString() } };
    }
    default:
      throw new InputError("operation", `unsupported operation ${key}`);
  }
}

// shape adjusts an answer after it arrives. The sender listing has no server-side state
// filter, so "approved only" narrows the page locally by the effective state the server
// computed; the cursor still follows the unfiltered page.
export function shape(resource: string, operation: string, param: Param, answer: Record<string, unknown>) {
  if (resource === "sender" && operation === "list" && param("approvedOnly", true) === true) {
    const senders = Array.isArray(answer.senders) ? answer.senders : [];
    return {
      ...answer,
      senders: senders.filter(
        (sender) => (sender as Record<string, unknown>)?.effective_state === "approved",
      ),
    };
  }
  return answer;
}
