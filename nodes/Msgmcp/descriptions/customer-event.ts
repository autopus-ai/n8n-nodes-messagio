import type { INodeProperties } from "n8n-workflow";

const both = { resource: ["customerEvent"], operation: ["track", "identify"] };
const consentOptions = [
  { name: "Unchanged", value: "" },
  { name: "Granted", value: "GRANTED" },
  { name: "Denied", value: "DENIED" },
];

export const customerEventOperations: INodeProperties = {
  displayName: "Operation",
  name: "operation",
  type: "options",
  noDataExpression: true,
  displayOptions: { show: { resource: ["customerEvent"] } },
  default: "track",
  options: [
    {
      name: "Track",
      value: "track",
      action: "Track a customer event",
      description: "Record one named event for a customer profile (POST /v1/track)",
    },
    {
      name: "Identify",
      value: "identify",
      action: "Identify a customer",
      description: "Set profile traits and consent for a customer (POST /v1/identify)",
    },
  ],
};

export const customerEventFields: INodeProperties[] = [
  // A tracked event is also what starts a Messagio automation, so the node says so where the
  // event is named rather than leaving the side effect to be discovered from a customer's phone.
  {
    displayName:
      "A tracked event starts every ACTIVE Messagio automation (console → 자동화) whose published trigger names this event, and those workflows may send messages. Events recorded by an automation never start another.",
    name: "automationNotice",
    type: "notice",
    default: "",
    displayOptions: { show: { resource: ["customerEvent"], operation: ["track"] } },
  },
  {
    displayName: "Event Name",
    name: "event",
    type: "string",
    required: true,
    default: "",
    placeholder: "order.completed",
    description: "Lowercase letters, digits and _ . : (no phone numbers or IDs in the name)",
    displayOptions: { show: { resource: ["customerEvent"], operation: ["track"] } },
  },
  {
    displayName: "User ID",
    name: "userId",
    type: "string",
    default: "",
    description: "Your own customer ID. Set this, an anonymous ID, or both.",
    displayOptions: { show: both },
  },
  {
    displayName: "Anonymous ID",
    name: "anonymousId",
    type: "string",
    default: "",
    description: "A device's lowercase UUIDv4, to merge its earlier anonymous events into the user",
    displayOptions: { show: both },
  },
  {
    displayName: "Properties (JSON)",
    name: "properties",
    type: "json",
    default: "{}",
    description: 'Event properties, for example {"order_id":"A-1","total":39000}; at most 64 keys and 8 KB',
    displayOptions: { show: { resource: ["customerEvent"], operation: ["track"] } },
  },
  {
    displayName: "Traits (JSON)",
    name: "traits",
    type: "json",
    default: "{}",
    description: 'Flat profile attributes, for example {"plan":"pro"}; null unsets one. email, name and external_id are reserved; phone links the customer\'s contact.',
    displayOptions: { show: { resource: ["customerEvent"], operation: ["identify"] } },
  },
  {
    displayName: "Analytics Consent",
    name: "consentAnalytics",
    type: "options",
    default: "",
    options: consentOptions,
    displayOptions: { show: { resource: ["customerEvent"], operation: ["identify"] } },
  },
  {
    displayName: "Marketing Consent",
    name: "consentMarketing",
    type: "options",
    default: "",
    description: "Record GRANTED only when your system holds the customer's marketing consent",
    options: consentOptions,
    displayOptions: { show: { resource: ["customerEvent"], operation: ["identify"] } },
  },
  {
    displayName: "Event ID",
    name: "eventId",
    type: "string",
    default: "",
    description:
      "Deduplication key for this event. Empty derives n8n-<execution id>-<node id>-<item index> and then requires Timestamp; map a business key (for example an order ID and state) so a retried workflow never records the event twice.",
    displayOptions: { show: both },
  },
  {
    displayName: "Timestamp",
    name: "timestamp",
    type: "string",
    default: "",
    placeholder: "2026-10-04T09:00:00.000Z",
    description:
      "When it happened, as a UTC instant. Required when Event ID is empty (map the source time) so a resend repeats the same event; with an explicit Event ID, empty uses now.",
    displayOptions: { show: both },
  },
];
