import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import type { AnyZodObject, ParameterType, RouteParameter } from "./types";

extendZodWithOpenApi(z);

type ParamsWithDefault = ParameterType & { default: {} | null };
type ParamsWithRequiredFalse = ParameterType & { required: false };
type OptionalParamResult<T extends z.ZodType, P extends ParameterType> = P extends ParamsWithRequiredFalse
  ? z.ZodOptional<T>
  : T;
type ConvertParamsResult<T extends z.ZodType, P extends ParameterType> = P extends ParamsWithDefault
  ? z.ZodDefault<OptionalParamResult<T, P>>
  : OptionalParamResult<T, P>;

export function convertParams<T extends z.ZodType>(field: T): T;
export function convertParams<T extends z.ZodType, P extends ParameterType>(
  field: T,
  params: P,
): ConvertParamsResult<T, P>;
export function convertParams<T extends z.ZodType>(field: T, params?: ParameterType): z.ZodType {
  let result: z.ZodType = field;

  if (params?.required === false) {
    result = result.optional();
  }

  if (params?.default !== undefined) {
    result = result.default(params.default);
  }

  const openapiParams: Record<string, unknown> = {};
  if (params?.example !== undefined) {
    openapiParams.example = params.example;
  }
  if (params?.format) {
    openapiParams.format = params.format;
  }
  if (params?.deprecated !== undefined) {
    openapiParams.deprecated = params.deprecated;
  }

  if (Object.keys(openapiParams).length > 0) {
    result = result.openapi(openapiParams);
  }

  if (params?.description) {
    result = result.describe(params.description);
  }

  return result;
}

function convertMaybeParams<T extends z.ZodType>(field: T, params: ParameterType | undefined): z.ZodType {
  if (params === undefined) {
    return convertParams(field);
  }

  return convertParams(field, params);
}

function isZodType(schema: unknown): schema is z.ZodType {
  return schema instanceof z.ZodType;
}

export function legacyTypeIntoZod<T extends z.ZodType>(type: T): T;
export function legacyTypeIntoZod<T extends z.ZodType, P extends ParameterType>(
  type: T,
  params: P,
): ConvertParamsResult<T, P>;
export function legacyTypeIntoZod(type: unknown, params?: ParameterType): z.ZodType;
export function legacyTypeIntoZod(type: unknown, params?: ParameterType): z.ZodType {
  if (type === null) {
    return Str({ required: false, ...params });
  }

  if (isZodType(type)) {
    return convertMaybeParams(type, params);
  }

  if (type === String) {
    return params === undefined ? Str() : Str(params);
  }

  if (typeof type === "string") {
    return Str({ ...params, example: params?.example ?? type });
  }

  if (type === Number) {
    return convertMaybeParams(z.number().openapi({ type: "number" }), params);
  }

  if (typeof type === "number") {
    return convertParams(z.number().openapi({ type: "number" }), { ...params, example: params?.example ?? type });
  }

  if (type === Boolean) {
    return convertMaybeParams(z.boolean().openapi({ type: "boolean" }), params);
  }

  if (typeof type === "boolean") {
    return convertParams(z.boolean().openapi({ type: "boolean" }), { ...params, example: params?.example ?? type });
  }

  if (type === Date) {
    return convertMaybeParams(
      z.iso.datetime({
        error: "Must be in the following format: YYYY-mm-ddTHH:MM:ssZ",
      }),
      params,
    );
  }

  if (Array.isArray(type)) {
    if (type.length === 0) {
      throw new Error("Arr must have a type");
    }

    return params === undefined ? Arr(type[0]) : Arr(type[0], params);
  }

  if (typeof type === "object" && type !== null) {
    return params === undefined ? Obj(type as Record<string, unknown>) : Obj(type as Record<string, unknown>, params);
  }

  if (typeof type === "function") {
    return legacyTypeIntoZod(type(params));
  }

  throw new Error("Unsupported legacy type");
}

export function Str(): z.ZodString;
export function Str<P extends ParameterType>(params: P): ConvertParamsResult<z.ZodString, P>;
export function Str(params?: ParameterType): z.ZodType {
  if (params === undefined) {
    return convertParams(z.string());
  }

  return convertParams(z.string(), params);
}

export function Arr<T extends z.ZodType>(innerType: T): z.ZodArray<T>;
export function Arr<T extends z.ZodType, P extends ParameterType>(
  innerType: T,
  params: P,
): ConvertParamsResult<z.ZodArray<T>, P>;
export function Arr(innerType: unknown): z.ZodArray<z.ZodType>;
export function Arr<P extends ParameterType>(
  innerType: unknown,
  params: P,
): ConvertParamsResult<z.ZodArray<z.ZodType>, P>;
export function Arr(innerType: unknown, params?: ParameterType): z.ZodType {
  const array = z.array(legacyTypeIntoZod(innerType));
  if (params === undefined) {
    return array;
  }

  return convertParams(array, params);
}

export function Obj<T extends z.ZodRawShape>(fields: T): z.ZodObject<T>;
export function Obj<T extends z.ZodRawShape, P extends ParameterType>(
  fields: T,
  params: P,
): ConvertParamsResult<z.ZodObject<T>, P>;
export function Obj(fields: Record<string, unknown>): z.ZodObject<any>;
export function Obj<P extends ParameterType>(
  fields: Record<string, unknown>,
  params: P,
): ConvertParamsResult<z.ZodObject<any>, P>;
export function Obj(fields: Record<string, unknown>, params?: ParameterType): z.ZodType {
  const parsed: Record<string, z.ZodType> = {};
  for (const [key, value] of Object.entries(fields)) {
    parsed[key] = legacyTypeIntoZod(value);
  }

  const object = z.object(parsed);
  if (params === undefined) {
    return object;
  }

  return convertParams(object, params);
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
