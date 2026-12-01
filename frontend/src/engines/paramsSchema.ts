import { z } from "zod";

/**
 * The JSON Schema subset engines may use in Manifest.ParamsSchema
 * (design §5.2). Studio builds its form from this; anything outside the
 * subset is ignored rather than guessed at.
 */

const IntegerProp = z.object({
  type: z.literal("integer"),
  title: z.string().max(64).optional(),
  minimum: z.number().int(),
  maximum: z.number().int(),
  default: z.number().int().optional(),
});
const EnumProp = z.object({
  type: z.literal("string"),
  title: z.string().max(64).optional(),
  enum: z.array(z.string().max(64)).min(1).max(32),
  default: z.string().optional(),
});
const BoolProp = z.object({ type: z.literal("boolean"), title: z.string().max(64).optional(), default: z.boolean().optional() });

const Prop = z.union([IntegerProp, EnumProp, BoolProp]);
export type ParamProp = z.infer<typeof Prop>;

const SchemaShape = z.object({ type: z.literal("object").optional(), properties: z.record(z.string(), z.unknown()).default({}) });

export type ParamValues = Record<string, number | string | boolean>;

export interface ParsedSchema {
  props: [string, ParamProp][];
  ignored: string[];
}

export function parseParamsSchema(raw: string): ParsedSchema {
  let json: unknown;
  try {
    json = JSON.parse(raw || "{}");
  } catch {
    return { props: [], ignored: ["(invalid JSON)"] };
  }
  const shape = SchemaShape.safeParse(json);
  if (!shape.success) return { props: [], ignored: ["(unsupported schema)"] };
  const props: [string, ParamProp][] = [];
  const ignored: string[] = [];
  for (const [key, value] of Object.entries(shape.data.properties)) {
    const p = Prop.safeParse(value);
    if (p.success && /^[A-Za-z][\w-]{0,31}$/.test(key)) props.push([key, p.data]);
    else ignored.push(key);
  }
  return { props, ignored };
}

export function defaults(schema: ParsedSchema): ParamValues {
  const out: ParamValues = {};
  for (const [key, p] of schema.props) {
    if (p.type === "integer") out[key] = p.default ?? p.minimum;
    else if (p.type === "string") out[key] = p.default && p.enum.includes(p.default) ? p.default : p.enum[0]!;
    else out[key] = p.default ?? false;
  }
  return out;
}

/**
 * Canonical params string: schema order, so equal choices give equal strings.
 * An engine without params gets "" (genesis refuses anything else, even "{}").
 */
export function encodeParams(schema: ParsedSchema, values: ParamValues): string {
  if (schema.props.length === 0) return "";
  return JSON.stringify(Object.fromEntries(schema.props.map(([k]) => [k, values[k]])));
}
