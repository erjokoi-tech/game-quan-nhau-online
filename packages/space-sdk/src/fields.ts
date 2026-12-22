import { createRequire } from "node:module";
import path from "node:path";
import type { z } from "zod";
import type { ActionsModule } from "./index";

type UnwrapZod<T> = T extends z.ZodOptional<infer U>
  ? UnwrapZod<U>
  : T extends z.ZodNullable<infer U>
    ? UnwrapZod<U>
    : T extends z.ZodDefault<infer U>
      ? UnwrapZod<U>
      : T;

type FieldPropsFor<T> = UnwrapZod<T> extends z.ZodNumber
  ? { min?: number; max?: number; step?: number }
  : { minLength?: number; maxLength?: number };

export type ActionFieldsMap<T extends ActionsModule> = {
  [K in keyof T]: T[K]["request"] extends z.ZodObject<infer Shape>
    ? { [F in keyof Shape]-?: FieldPropsFor<Shape[F]> }
    : Record<string, { minLength?: number; maxLength?: number }>;
};

interface LooseZodSchema {
  minLength?: number | null;
  maxLength?: number | null;
  minValue?: number | null;
  maxValue?: number | null;
  isInt?: boolean;
  unwrap?: () => LooseZodSchema;
  _zod?: {
    def?: {
      type?: string;
      innerType?: LooseZodSchema;
      checks?: Array<{
        _zod?: {
          def?: {
            check?: string;
            minimum?: number;
            maximum?: number;
            value?: number;
          };
        };
      }>;
    };
  };
  shape?: Record<string, LooseZodSchema>;
}

function unwrapSchema(raw: LooseZodSchema): LooseZodSchema {
  let cur = raw;
  for (let i = 0; i < 8; i++) {
    const defType = cur?._zod?.def?.type;
    if (
      (defType === "optional" || defType === "nullable" || defType === "default") &&
      cur._zod?.def?.innerType
    ) {
      cur = cur._zod.def.innerType;
      continue;
    }
    if (typeof cur?.unwrap === "function" && (defType === "optional" || defType === "nullable")) {
      cur = cur.unwrap();
      continue;
    }
    break;
  }
  return cur;
}

function extractFieldProps(rawSchema: LooseZodSchema): Record<string, number> {
  const schema = unwrapSchema(rawSchema);
  const defType = schema?._zod?.def?.type;
  const props: Record<string, number> = {};

  if (defType === "number" || defType === "int") {
    if (typeof schema.minValue === "number" && Number.isFinite(schema.minValue)) {
      props.min = schema.minValue;
    }
    if (typeof schema.maxValue === "number" && Number.isFinite(schema.maxValue)) {
      props.max = schema.maxValue;
    }
    if (schema.isInt || defType === "int") {
      props.step = 1;
    }
    const checks = schema._zod?.def?.checks;
    if (Array.isArray(checks)) {
      for (const chk of checks) {
        const d = chk?._zod?.def;
        if (!d) continue;
        if (d.check === "greater_than" && typeof d.value === "number" && props.min === undefined) {
          props.min = d.value;
        }
        if (d.check === "less_than" && typeof d.value === "number" && props.max === undefined) {
          props.max = d.value;
        }
        if (d.check === "number_format" && props.step === undefined) {
          props.step = 1;
        }
      }
    }
    return props;
  }

  // String (or fallback): NEVER emit type/min/max/step because these spread onto <textarea>.
  if (typeof schema.minLength === "number" && schema.minLength > 0) {
    props.minLength = schema.minLength;
  }
  if (typeof schema.maxLength === "number" && schema.maxLength > 0) {
    props.maxLength = schema.maxLength;
  }
  const checks = schema._zod?.def?.checks;
  if (Array.isArray(checks)) {
    for (const chk of checks) {
      const d = chk?._zod?.def;
      if (!d) continue;
      if (d.check === "min_length" && typeof d.minimum === "number" && props.minLength === undefined) {
        props.minLength = d.minimum;
      }
      if (d.check === "max_length" && typeof d.maximum === "number" && props.maxLength === undefined) {
        props.maxLength = d.maximum;
      }
    }
  }
  return props;
}

export function actionFields<T extends ActionsModule>(): ActionFieldsMap<T> {
  const actionsPath = path.resolve(process.cwd(), "server/src/actions.ts");
  const req = createRequire(import.meta.url);
  // Loaded only at Bun compile time inside `with { type: "macro" }`.
  const mod = req(actionsPath) as {
    Actions?: Record<string, { request?: LooseZodSchema }>;
  };
  const actions = mod.Actions ?? {};
  const out: Record<string, Record<string, Record<string, number>>> = {};
  for (const [actionName, def] of Object.entries(actions)) {
    const fields: Record<string, Record<string, number>> = {};
    const reqShape = def?.request?.shape;
    if (reqShape && typeof reqShape === "object") {
      for (const [fieldName, fieldSchema] of Object.entries(reqShape)) {
        fields[fieldName] = extractFieldProps(fieldSchema);
      }
    }
    out[actionName] = fields;
  }
  return out as ActionFieldsMap<T>;
}
