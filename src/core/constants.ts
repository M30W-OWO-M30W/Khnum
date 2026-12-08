/** Working name. The id is used for the folder name and the flag namespace, so rename in one go before any release. */
export const MODULE_ID = "khnum";

/** Version of the data kept in document flags. Bump only together with a migration. */
export const FLAG_SCHEMA = 1;

export const FLAGS = {
  /** URL of the figure model assigned to a token or actor. */
  model: "model",
  /** Optional per-model part visibility, e.g. which weapon is in hand. */
  parts: "parts",
  schema: "schema",
} as const;
