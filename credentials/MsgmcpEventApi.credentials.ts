import type { IAuthenticateGeneric, ICredentialType, INodeProperties } from "n8n-workflow";

// The CRM ingest key is a separate key type from the customer API key: it can only write
// events and identities, and a customer API key is refused on the ingest routes. Keeping it in
// its own credential means a workflow that only records events never holds a sending key.
// There is no credential test: the ingest routes are write-only, and the cheapest probe would
// record an event in the workspace.
export class MsgmcpEventApi implements ICredentialType {
  name = "msgmcpEventApi";
  displayName = "Messagio Event Ingest API";
  icon = "file:msgmcp.svg" as const;
  documentationUrl = "https://messag.io/developers";
  properties: INodeProperties[] = [
    {
      displayName: "Secret Event Key",
      name: "secretKey",
      type: "string",
      typeOptions: { password: true },
      required: true,
      default: "",
      placeholder: "msk_ev_…",
      description: "Secret ingest key (msk_ev_<id>.<secret>), not a customer API key or a publishable pk_ key",
    },
    {
      displayName: "Ingest Base URL",
      name: "ingestBaseUrl",
      type: "string",
      required: true,
      default: "",
      placeholder: "https://api.messag.io",
      description: "Public origin serving /v1/track and /v1/identify",
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: "generic",
    properties: { headers: { Authorization: "=Bearer {{$credentials.secretKey}}" } },
  };
}
