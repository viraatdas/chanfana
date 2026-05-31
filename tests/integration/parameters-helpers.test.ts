import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import { Arr, legacyTypeIntoZod, Obj, Str } from "../../src";

describe("parameter helpers", () => {
  it("preserves type inference for Obj and Arr", () => {
    const schema = Obj({ items: Arr(Str()) });

    expectTypeOf<z.infer<typeof schema>>().toEqualTypeOf<{ items: Array<string> }>();
    expect(schema.parse({ items: ["one", "two"] })).toEqual({ items: ["one", "two"] });
  });

  it("types optional helper params as optional schemas", () => {
    const optionalString = Str({ required: false });
    const optionalArray = Arr(Str(), { required: false });
    const optionalObject = Obj({ items: Arr(Str()) }, { required: false });
    const schema = Obj({ maybe: optionalString, values: optionalArray });

    expectTypeOf(optionalString).toEqualTypeOf<z.ZodOptional<z.ZodString>>();
    expectTypeOf<z.infer<typeof optionalString>>().toEqualTypeOf<string | undefined>();
    expectTypeOf<z.infer<typeof optionalArray>>().toEqualTypeOf<Array<string> | undefined>();
    expectTypeOf<z.infer<typeof optionalObject>>().toEqualTypeOf<{ items: Array<string> } | undefined>();
    expectTypeOf<z.infer<typeof schema>>().toEqualTypeOf<{
      maybe?: string | undefined;
      values?: Array<string> | undefined;
    }>();
    expect(optionalString.safeParse(undefined).success).toBe(true);
    expect(optionalArray.safeParse(undefined).success).toBe(true);
    expect(optionalObject.safeParse(undefined).success).toBe(true);
  });

  it("preserves params for string literal legacy types", () => {
    const schema = legacyTypeIntoZod("example", { description: "Literal example", required: false });

    expect(schema.description).toBe("Literal example");
    expect(schema.safeParse(undefined).success).toBe(true);
  });
});
