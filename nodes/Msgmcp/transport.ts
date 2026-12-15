import { NodeApiError } from "n8n-workflow";
import type { IDataObject, IExecuteFunctions, IHttpRequestOptions, JsonObject } from "n8n-workflow";
import { origin } from "./validate";

// The API answers on two listeners: the public origin serves senders and wallet reads, the
// composition (P5) origin serves preview, send, status and search. They are configured
// separately and never guessed from each other, matching @messagio/sdk.
// The ingest target is the CRM event listener, reached with the separate event credential.
export type Target = "public" | "composition" | "ingest";

export interface PlannedRequest {
  target: Target;
  method: "GET" | "POST";
  path: string;
  qs?: Record<string, string | number>;
  body?: Record<string, unknown>;
  idempotencyKey?: string;
}

export const credentialName = "msgmcpApi";
export const eventCredentialName = "msgmcpEventApi";

// errorCode reads the stable code from either error envelope: the composition listener
// answers {"error":{"code"}} and the public listener answers {"code","message"}. Only the
// code is surfaced; raw server messages are dropped as @messagio/sdk does, because they may
// echo request content.
export function errorCode(body: unknown): string | undefined {
  let value = body;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return;
    }
  }
  if (!value || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const nested = record.error as Record<string, unknown> | undefined;
  const code = nested && typeof nested === "object" ? nested.code : record.code;
  return typeof code === "string" && /^[a-z_]{1,64}$/.test(code) ? code : undefined;
}

function failureParts(error: unknown): { status?: number; code?: string } {
  const e = (error ?? {}) as Record<string, any>;
  const response = e.response ?? e.cause?.response ?? e.context?.response;
  const raw = e.httpCode ?? response?.status ?? response?.statusCode;
  const status = Number.isInteger(Number(raw)) && Number(raw) >= 100 ? Number(raw) : undefined;
  return { status, code: errorCode(response?.body ?? response?.data ?? e.cause?.error ?? e.error) };
}

export async function msgmcpRequest(
  this: IExecuteFunctions,
  plan: PlannedRequest,
  itemIndex: number,
): Promise<IDataObject> {
  const name = plan.target === "ingest" ? eventCredentialName : credentialName;
  const credentials = await this.getCredentials(name, itemIndex);
  const base =
    plan.target === "ingest"
      ? origin("ingestBaseUrl", credentials.ingestBaseUrl)
      : plan.target === "public"
        ? origin("publicBaseUrl", credentials.publicBaseUrl)
        : origin("compositionBaseUrl", credentials.compositionBaseUrl);
  const headers: IDataObject = { Accept: "application/json" };
  if (plan.idempotencyKey !== undefined) headers["Idempotency-Key"] = plan.idempotencyKey;
  const options: IHttpRequestOptions = {
    method: plan.method,
    url: base + plan.path,
    headers,
    json: true,
    // A redirect would carry the bearer key to an origin the user never configured.
    disableFollowRedirect: true,
  };
  if (plan.qs) options.qs = plan.qs;
  if (plan.body) options.body = plan.body as IDataObject;
  let answer: IDataObject;
  try {
    answer = (await this.helpers.httpRequestWithAuthentication.call(this, name, options)) as IDataObject;
  } catch (error) {
    const { status, code } = failureParts(error);
    const uncertain = plan.idempotencyKey !== undefined && (status === undefined || status >= 500);
    throw new NodeApiError(this.getNode(), { code: code ?? "http_error" } as JsonObject, {
      itemIndex,
      httpCode: status === undefined ? undefined : String(status),
      message: `msgmcp request failed (${status ?? "network"}${code ? ", " + code : ""})`,
      // After a send the failure may not mean the server refused it. Re-running with the
      // same idempotency key reconciles; a new key could send a second message.
      description: uncertain
        ? "The send outcome is uncertain. Retry only with the same idempotency key."
        : plan.target === "ingest" && (status === undefined || status === 429 || status >= 500)
          ? "Retry with the same event ID and timestamp; a repeat is counted as a duplicate."
          : code && gateAdvice[code]
            ? gateAdvice[code]
            : undefined,
    });
  }
  // An unbound API key's send is held for a workspace administrator (사후승인): nothing was sent,
  // so the item fails with the approval id rather than flowing on as if it had been accepted.
  if (answer?.status === "post_approval_pending") {
    throw new NodeApiError(this.getNode(), { code: "post_approval_pending" } as JsonObject, {
      itemIndex,
      httpCode: "202",
      message: `msgmcp send held for approval (${String(answer.approval_id ?? "")})`,
      description: gateAdvice.post_approval_pending,
    });
  }
  return answer;
}

// The step-up gate's answers are definite: retrying the same item changes nothing until a
// person acts in the msgmcp console.
const gateAdvice: Record<string, string> = {
  post_approval_pending:
    "Nothing was sent yet: a workspace OWNER or ADMIN must approve it in the console (Settings > Send security). It is sent once when approved; do not re-run the item.",
  unbound_credential_blocked:
    "This API key has no IP or certificate binding and the workspace refuses unbound keys. Bind the key to n8n's outbound IP range in the console.",
  post_approval_rate_limited:
    "Nothing was sent: too many sends from this key are already waiting for approval. Ask a workspace OWNER or ADMIN to clear the post-approval queue, or bind the key to its IP range, before sending more.",
  send_body_noncanonical:
    "Nothing was sent: the request repeats a field under a different letter case. Send each field once, spelled exactly as documented.",
  credential_binding_mismatch:
    "This API key is bound to other IP ranges or a client certificate. Run n8n from the bound network or update the binding.",
};
