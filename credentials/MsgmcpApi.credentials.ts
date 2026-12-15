import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from "n8n-workflow";

// The customer API key travels only as a bearer header. Both origins are required because
// the public and composition listeners are separate deployments; nothing is defaulted, so a
// workflow can never send to a host the user did not type.
export class MsgmcpApi implements ICredentialType {
  name = "msgmcpApi";
  displayName = "Messagio API";
  icon = "file:msgmcp.svg" as const;
  documentationUrl = "https://messag.io/developers";
  properties: INodeProperties[] = [
    {
      displayName: "API Key",
      name: "apiKey",
      type: "string",
      typeOptions: { password: true },
      required: true,
      default: "",
      description: "Customer API key (not a member session or bridge credential)",
    },
    {
      displayName: "Public Base URL",
      name: "publicBaseUrl",
      type: "string",
      required: true,
      default: "",
      placeholder: "https://api.messag.io",
      description: "Origin serving senders and wallet reads",
    },
    {
      displayName: "Composition Base URL",
      name: "compositionBaseUrl",
      type: "string",
      required: true,
      default: "",
      placeholder: "https://api.messag.io",
      description: "Origin serving message preview, send, status and search",
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: "generic",
    properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey}}" } },
  };

  // One sender row is the cheapest read that proves the key and the public origin.
  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.publicBaseUrl.replace(/\\/+$/, "")}}',
      url: "/v1/senders",
      qs: { limit: 1 },
    },
  };
}
