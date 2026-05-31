import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { Arr, Obj, Str } from "../../src";

const helperSchema = Obj({
  items: Arr(Str()),
  nested: Obj({
    count: z.number(),
  }),
});

const optionalHelperSchema = Obj({
  name: Str({ required: false }),
  tags: Arr(Str(), { required: false }),
});

describe("parameter helpers", () => {
  it("preserve Obj and Arr inference", () => {
    expectTypeOf<z.infer<typeof helperSchema>>().toEqualTypeOf<{
      items: string[];
      nested: {
        count: number;
      };
    }>();

    expect(helperSchema.parse({ items: ["one"], nested: { count: 1 } })).toEqual({
      items: ["one"],
      nested: {
        count: 1,
      },
    });
  });

  it("preserve optional wrapper inference for required false params", () => {
    const optionalString = Str({ required: false });

    expectTypeOf(optionalString).toEqualTypeOf<z.ZodOptional<z.ZodString>>();
    expectTypeOf<z.infer<typeof optionalHelperSchema>>().toEqualTypeOf<{
      name?: string | undefined;
      tags?: string[] | undefined;
    }>();

    // @ts-expect-error required false returns a ZodOptional wrapper, not a ZodString.
    type _OptionalStringMin = (typeof optionalString)["min"];

    expect(optionalString.safeParse(undefined).success).toBe(true);
    expect(typeof (optionalString as unknown as { min?: unknown }).min).toBe("undefined");
    expect(optionalHelperSchema.parse({})).toEqual({});
  });
});
