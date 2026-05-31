import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import type { AnyZodObject, ParameterType, RouteParameter } from "./types";

extendZodWithOpenApi(z);

type DefinedDefaultValue = {} | null;
type OptionalParameterType = ParameterType & { required: false };
type DefaultParameterType = ParameterType & { default: DefinedDefaultValue };
type ConvertParamsResult<T extends z.ZodType, P extends ParameterType | undefined> = P extends DefaultParameterType
  ? P extends OptionalParameterType
    ? z.ZodDefault<z.ZodOptional<T>>
    : z.ZodDefault<T>
  : P extends OptionalParameterType
    ? z.ZodOptional<T>
    : T;

function isZodType(schema: unknown): schema is z.ZodType {
  return (
    typeof schema === "object" &&
    schema !== null &&
    "_zod" in schema &&
    "safeParse" in schema &&
    typeof (schema as z.ZodType).safeParse === "function"
  );
}

/**
 * @deprecated Use native Zod schemas directly.
 */
export function convertParams<T extends z.ZodType, P extends ParameterType | undefined = undefined>(
  field: T,
  params?: P,
): ConvertParamsResult<T, P> {
  if (!params) return field as ConvertParamsResult<T, P>;

  let schema: z.ZodType = field;

  if (params.required === false) {
    schema = schema.optional();
  }

  if (params.description) {
    schema = schema.describe(params.description);
  }

  if (params.default !== undefined) {
    schema = schema.default(params.default);
  }

  const openapiParams: Record<string, unknown> = {};
  if (params.deprecated !== undefined) {
    openapiParams.deprecated = params.deprecated;
  }
  if (params.example !== undefined) {
    openapiParams.example = params.example;
  }
  if (params.format) {
    openapiParams.format = params.format;
  }

  if (Object.keys(openapiParams).length > 0) {
    schema = schema.openapi(openapiParams);
  }

  return schema as ConvertParamsResult<T, P>;
}

/**
 * @deprecated Use native Zod schemas directly.
 */
export function legacyTypeIntoZod<T extends z.ZodType, P extends ParameterType | undefined = undefined>(
  type: T,
  params?: P,
): ConvertParamsResult<T, P>;
export function legacyTypeIntoZod<P extends ParameterType | undefined = undefined>(
  type: unknown,
  params?: P,
): ConvertParamsResult<z.ZodType, P>;
export function legacyTypeIntoZod(type: unknown, params?: ParameterType): z.ZodType {
  if (type === null) {
    return Str({ ...params, required: false });
  }

  if (isZodType(type)) {
    return convertParams(type, params);
  }

  if (type === String) {
    return Str(params);
  }

  if (typeof type === "string") {
    return Str({ ...params, example: type });
  }

  if (type === Number) {
    return convertParams(z.number(), params);
  }

  if (typeof type === "number") {
    return convertParams(z.number(), { ...params, example: type });
  }

  if (type === Boolean) {
    return convertParams(z.boolean(), params);
  }

  if (typeof type === "boolean") {
    return convertParams(z.boolean(), { ...params, example: type });
  }

  if (type === Date) {
    return convertParams(z.iso.datetime(), params);
  }

  if (Array.isArray(type)) {
    if (type.length === 0) {
      throw new Error("Arr must have a type");
    }

    return Arr(type[0], params);
  }

  if (typeof type === "object") {
    return Obj(type as Record<string, unknown>, params);
  }

  if (typeof type === "function") {
    return legacyTypeIntoZod(type(params));
  }

  throw new Error("Unsupported legacy type");
}

/**
 * @deprecated Use `z.string()` directly.
 */
export function Str<P extends ParameterType | undefined = undefined>(params?: P): ConvertParamsResult<z.ZodString, P> {
  return convertParams<z.ZodString, P>(z.string(), params);
}

/**
 * @deprecated Use `z.array()` directly.
 */
export function Arr<T extends z.ZodType, P extends ParameterType | undefined = undefined>(
  innerType: T,
  params?: P,
): ConvertParamsResult<z.ZodArray<T>, P>;
export function Arr<P extends ParameterType | undefined = undefined>(
  innerType: unknown,
  params?: P,
): ConvertParamsResult<z.ZodArray<z.ZodType>, P>;
export function Arr(innerType: unknown, params?: ParameterType): z.ZodType {
  return convertParams(legacyTypeIntoZod(innerType).array(), params);
}

/**
 * @deprecated Use `z.object()` directly.
 */
export function Obj<T extends z.ZodRawShape, P extends ParameterType | undefined = undefined>(
  fields: T,
  params?: P,
): ConvertParamsResult<z.ZodObject<T>, P>;
export function Obj<P extends ParameterType | undefined = undefined>(
  fields: object,
  params?: P,
): ConvertParamsResult<z.ZodObject<any>, P>;
export function Obj(fields: object, params?: ParameterType): z.ZodType {
  const parsed: Record<string, z.ZodType> = {};

  for (const [key, value] of Object.entries(fields)) {
    parsed[key] = legacyTypeIntoZod(value);
  }

  return convertParams(z.object(parsed), params);
}

/**
 * Helper function to unwrap optional/nullable types and check instanceof.
 * Handles Zod's wrapper types like ZodOptional, ZodNullable, ZodDefault.
 *
 * @param schema - The Zod schema to check
 * @param ZodClass - The Zod class to check against
 * @returns True if the unwrapped schema is an instance of ZodClass
 */
function unwrapAndCheck(schema: any, ZodClass: any): boolean {
  let current = schema;
  // Check first before unwrapping (important for arrays which also have .unwrap())
  if (current instanceof ZodClass) {
    return true;
  }
  // Unwrap optional/nullable/default wrappers
  while (current && typeof current.unwrap === "function") {
    current = current.unwrap();
    if (current instanceof ZodClass) {
      return true;
    }
  }
  return false;
}

/**
 * Coerces input data to match expected Zod schema types.
 * Handles query strings, path params, headers, and cookies.
 *
 * Transformations:
 * - Empty strings → null
 * - Duplicate keys → arrays
 * - String "true"/"false" → boolean (for ZodBoolean)
 * - Numeric strings → numbers (for ZodNumber)
 * - Numeric strings → BigInt (for ZodBigInt)
 * - Date strings → Date objects (for ZodDate)
 *
 * @param data - The input data (URLSearchParams or plain object)
 * @param schema - Optional Zod schema to guide coercion
 * @returns Coerced data object or null if empty
 */
export function coerceInputs(data: Record<string, any>, schema?: RouteParameter): Record<string, any> | null {
  // For older node versions, searchParams is just an object without the size property
  if (data.size === 0 || (data.size === undefined && typeof data === "object" && Object.keys(data).length === 0)) {
    return null;
  }

  const params: Record<string, any> = {};
  const entries = data.entries ? data.entries() : Object.entries(data);
  for (let [key, value] of entries) {
    // Query, path and headers can be empty strings, that should equal to null as nothing was provided
    if (value === "") {
      value = null;
    }

    if (params[key] === undefined) {
      params[key] = value;
    } else if (!Array.isArray(params[key])) {
      params[key] = [params[key], value];
    } else {
      params[key].push(value);
    }

    let innerType;
    if (schema && (schema as AnyZodObject).shape && (schema as AnyZodObject).shape[key]) {
      innerType = (schema as AnyZodObject).shape[key];
    } else if (schema) {
      // Fallback for Zod effects
      innerType = schema;
    }

    // Soft transform query strings into expected types
    if (innerType && params[key] !== null) {
      if (unwrapAndCheck(innerType, z.ZodArray) && !Array.isArray(params[key])) {
        params[key] = [params[key]];
      } else if (unwrapAndCheck(innerType, z.ZodBoolean) && typeof params[key] === "string") {
        const _val = params[key].toLowerCase().trim();
        if (_val === "true" || _val === "false") {
          params[key] = _val === "true";
        }
      } else if (unwrapAndCheck(innerType, z.ZodNumber) && typeof params[key] === "string") {
        params[key] = Number.parseFloat(params[key]);
      } else if (unwrapAndCheck(innerType, z.ZodBigInt) && typeof params[key] === "string") {
        try {
          params[key] = BigInt(params[key]);
        } catch {
          // If BigInt conversion fails, leave as string for Zod to handle validation
        }
      } else if (unwrapAndCheck(innerType, z.ZodDate) && typeof params[key] === "string") {
        params[key] = new Date(params[key]);
      }
    }
  }

  return params;
}
