import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fromHono } from "../../src";
import { OpenAPIRoute } from "../../src/route";
import { jsonResp } from "../../src/utils";

class ToDoGet extends OpenAPIRoute {
  schema = {
    tags: ["ToDo"],
    summary: "Get a single ToDo",
    request: {
      params: z.object({
        id: z.number(),
      }),
    },
    responses: {
      "200": {
        description: "example",
        content: {
          "application/json": {
            schema: z.object({
              todo: z.object({
                lorem: z.string(),
                ipsum: z.string(),
              }),
            }),
          },
        },
      },
    },
  };

  async handle(_request: Request, _env: any, _context: any) {
    return {
      todo: {
        lorem: "lorem",
        ipsum: "ipsum",
      },
    };
  }
}

class TaskListEndpoint extends OpenAPIRoute {
  schema = {
    tags: ["Tasks"],
    summary: "List tasks",
    responses: {
      "200": {
        description: "Tasks",
        content: {
          "application/json": {
            schema: z.object({
              tasks: z.array(z.object({ name: z.string() })),
            }),
          },
        },
      },
    },
  };

  async handle(_request: Request, _env: any, _context: any) {
    return {
      tasks: [{ name: "Test task" }],
    };
  }
}

const innerRouter = fromHono(new Hono());

innerRouter.all("/todo/:id", ToDoGet);
innerRouter.all("*", () => jsonResp({ message: "Not Found" }, { status: 404 }));

const router = fromHono(new Hono(), {
  schema: {
    info: {
      title: "Radar Worker API",
      version: "1.0",
    },
  },
});

router.route("/api/v1", innerRouter);
router.all("*", () => new Response("Not Found.", { status: 404 }));

describe("innerRouter", () => {
  it("simpleSuccessfulCall", async () => {
    const request = await router.fetch(new Request("http://localhost:8080/api/v1/todo/1"));
    const resp = await request.json();

    expect(request.status).toEqual(200);
    expect(resp).toEqual({
      todo: {
        lorem: "lorem",
        ipsum: "ipsum",
      },
    });
  });

  it("test .all()", async () => {
    const request = await router.fetch(
      new Request("http://localhost:8080/api/v1/todo/1", {
        method: "POST",
      }),
    );
    const resp = await request.json();

    expect(request.status).toEqual(200);
    expect(resp).toEqual({
      todo: {
        lorem: "lorem",
        ipsum: "ipsum",
      },
    });
    const request2 = await router.fetch(
      new Request("http://localhost:8080/api/v1/todo/1", {
        method: "PATCH",
      }),
    );
    const resp2 = await request2.json();

    expect(request2.status).toEqual(200);
    expect(resp2).toEqual({
      todo: {
        lorem: "lorem",
        ipsum: "ipsum",
      },
    });
  });

  it("innerCatchAll", async () => {
    const request = await router.fetch(new Request("http://localhost:8080/api/v1/asd"));
    const resp = await request.json();

    expect(request.status).toEqual(404);
    expect(resp).toEqual({ message: "Not Found" });
  });

  it("outerCatchAll", async () => {
    const request = await router.fetch(new Request("http://localhost:8080/asd"));
    const resp = await request.text();

    expect(request.status).toEqual(404);
    expect(resp).toEqual("Not Found.");
  });

  it("nested router with base path", async () => {
    const innerRouter = fromHono(new Hono());
    innerRouter.get("/todo/:id", ToDoGet);

    const router = fromHono(new Hono());
    router.route("/api/v1/:prefix", innerRouter);

    const request = await router.fetch(new Request("http://localhost:8080/openapi.json"));
    const resp = await request.json();

    expect(request.status).toEqual(200);
    expect(resp).toEqual({
      components: {
        parameters: {},
        schemas: {},
      },
      info: {
        title: "OpenAPI",
        version: "1.0.0",
      },
      openapi: "3.1.0",
      paths: {
        "/api/v1/{prefix}/todo/{id}": {
          get: {
            operationId: "get_ToDoGet",
            parameters: [
              {
                in: "path",
                name: "id",
                required: true,
                schema: {
                  type: "number",
                },
              },
            ],
            responses: {
              "200": {
                content: {
                  "application/json": {
                    schema: {
                      properties: {
                        todo: {
                          properties: {
                            ipsum: {
                              type: "string",
                            },
                            lorem: {
                              type: "string",
                            },
                          },
                          required: ["lorem", "ipsum"],
                          type: "object",
                        },
                      },
                      required: ["todo"],
                      type: "object",
                    },
                  },
                },
                description: "example",
              },
            },
            summary: "Get a single ToDo",
            tags: ["ToDo"],
          },
        },
      },
      webhooks: {},
    });
  });

  it("mounted sub-app docs use relative OpenAPI schema URLs", async () => {
    const api = new Hono();
    const openapi = fromHono(api, {
      schema: {
        servers: [
          {
            url: "https://api.example.com/v1",
          },
        ],
      },
    });

    openapi.get("/api/tasks", TaskListEndpoint);

    const app = new Hono();
    app.route("/v1", api);

    const docsRequest = await app.fetch(new Request("https://api.example.com/v1/docs"));
    const docsHtml = await docsRequest.text();

    expect(docsRequest.status).toEqual(200);
    expect(docsHtml).toContain("url: 'openapi.json'");
    expect(docsHtml).not.toContain("url: '/openapi.json'");

    const redocRequest = await app.fetch(new Request("https://api.example.com/v1/redocs"));
    const redocHtml = await redocRequest.text();

    expect(redocRequest.status).toEqual(200);
    expect(redocHtml).toContain('spec-url="openapi.json"');

    const schemaRequest = await app.fetch(new Request("https://api.example.com/v1/openapi.json"));
    const schema = (await schemaRequest.json()) as { paths: Record<string, any>; servers?: Array<{ url: string }> };

    expect(schemaRequest.status).toEqual(200);
    expect(schema.paths["/api/tasks"]).toBeDefined();
    expect(schema.servers).toEqual([{ url: "https://api.example.com/v1" }]);
  });
});
