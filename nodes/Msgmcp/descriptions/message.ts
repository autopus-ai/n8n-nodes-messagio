import type { INodeProperties } from "n8n-workflow";

const composing = { resource: ["message"], operation: ["preview", "send"] };

export const messageOperations: INodeProperties = {
  displayName: "Operation",
  name: "operation",
  type: "options",
  noDataExpression: true,
  displayOptions: { show: { resource: ["message"] } },
  default: "preview",
  options: [
    {
      name: "Preview",
      value: "preview",
      action: "Preview a message",
      description: "Render the composition and resolve its type without sending",
    },
    {
      name: "Send",
      value: "send",
      action: "Send a message",
      description: "Accept one message for immediate sending (requires an idempotency key)",
    },
    {
      name: "Get",
      value: "get",
      action: "Get a message status",
      description: "Read the current state of one accepted message",
    },
  ],
};

export const messageFields: INodeProperties[] = [
  {
    displayName: "Sender ID",
    name: "senderId",
    type: "string",
    required: true,
    default: "",
    description: "Identifier of an approved sender (see Sender → List)",
    displayOptions: { show: composing },
  },
  {
    displayName: "Recipient",
    name: "recipient",
    type: "string",
    required: true,
    default: "",
    placeholder: "+821012345678",
    description: "Recipient number in E.164 form",
    displayOptions: { show: composing },
  },
  {
    displayName: "Classification",
    name: "classification",
    type: "options",
    default: "TRANSACTIONAL",
    options: [
      { name: "Transactional", value: "TRANSACTIONAL" },
      { name: "Advertisement", value: "ADVERTISEMENT" },
    ],
    displayOptions: { show: composing },
  },
  {
    displayName: "Mode",
    name: "mode",
    type: "options",
    default: "TEST",
    description: "TEST is not a promise of free delivery or of no balance hold",
    options: [
      { name: "Test", value: "TEST" },
      { name: "Normal", value: "NORMAL" },
    ],
    displayOptions: { show: composing },
  },
  {
    displayName: "Requested Type",
    name: "requestedType",
    type: "options",
    default: "AUTO",
    options: [
      { name: "Auto", value: "AUTO" },
      { name: "SMS", value: "SMS" },
      { name: "LMS", value: "LMS" },
      { name: "MMS", value: "MMS" },
    ],
    displayOptions: { show: composing },
  },
  {
    displayName: "Body",
    name: "body",
    type: "string",
    required: true,
    default: "",
    typeOptions: { rows: 4 },
    description: "Message body, up to 2000 UTF-8 bytes; #{name} placeholders use Variables",
    displayOptions: { show: composing },
  },
  {
    displayName: "Idempotency Key",
    name: "idempotencyKey",
    type: "string",
    default: "",
    description:
      "Stable key for this send. Empty derives n8n-<execution id>-<item index>; map a business key (for example an order ID) so a re-run never sends twice.",
    displayOptions: { show: { resource: ["message"], operation: ["send"] } },
  },
  {
    displayName: "Additional Fields",
    name: "additionalFields",
    type: "collection",
    placeholder: "Add Field",
    default: {},
    displayOptions: { show: composing },
    options: [
      { displayName: "Title", name: "title", type: "string", default: "", description: "LMS/MMS title, up to 64 UTF-8 bytes" },
      {
        displayName: "Variables (JSON)",
        name: "variables",
        type: "json",
        default: "{}",
        description: 'Values for #{name} placeholders, for example {"name":"Kim"}',
      },
      {
        displayName: "Media Asset ID",
        name: "mediaAssetId",
        type: "string",
        default: "",
        description: "One uploaded JPEG asset; only with requested type MMS or AUTO",
      },
      {
        displayName: "Advertising Compose",
        name: "adCompose",
        type: "options",
        default: "auto",
        description:
          "Advertisement only; refused with Transactional. Auto (the server default) inserts the (광고) label, the sender name and the 무료거부 080 footer, which can turn an SMS into an LMS. Manual inserts nothing and refuses a body that lacks them.",
        options: [
          { name: "Auto", value: "auto" },
          { name: "Manual", value: "manual" },
        ],
      },
      {
        displayName: "Advertising Sender Name",
        name: "adSenderName",
        type: "string",
        default: "",
        description:
          "Advertisement only. Sender name for this send instead of the workspace display name: 1-20 characters (at most 60 UTF-8 bytes), one line, no URL or phone number.",
      },
      {
        displayName: "Night Policy",
        name: "nightPolicy",
        type: "options",
        default: "defer",
        description:
          "Advertisement only. What an immediate send inside the 20:50-08:01 KST night window does. Do not add this field to keep the server default.",
        options: [
          { name: "Defer", value: "defer" },
          { name: "Refuse", value: "refuse" },
          { name: "Allow", value: "allow" },
        ],
      },
    ],
  },
  {
    displayName: "Message ID",
    name: "messageId",
    type: "string",
    required: true,
    default: "",
    displayOptions: { show: { resource: ["message"], operation: ["get"] } },
  },
];
