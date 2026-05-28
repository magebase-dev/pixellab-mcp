import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  SUPPORTED_PATHS,
  buildAnimateWithSkeletonRequest,
  buildAnimateWithTextV3Request,
  buildGenerateUiV2Request,
} from "../src/server.js";

type OpenApiDoc = {
  paths: Record<string, any>;
  components: {
    schemas: Record<string, { properties?: Record<string, unknown> }>;
  };
};

function loadOpenApi(): OpenApiDoc {
  const openapiPath = resolve(process.cwd(), "openapi.json");
  return JSON.parse(readFileSync(openapiPath, "utf8")) as OpenApiDoc;
}

function getSchemaProps(openapi: OpenApiDoc, path: string): Set<string> {
  const operation = openapi.paths[path]?.post ?? openapi.paths[path]?.get;
  const schemaRef = operation?.requestBody?.content?.["application/json"]?.schema?.$ref;
  if (!schemaRef) {
    return new Set<string>();
  }

  const schemaName = schemaRef.split("/").at(-1);
  if (!schemaName) {
    return new Set<string>();
  }

  return new Set(Object.keys(openapi.components.schemas[schemaName]?.properties ?? {}));
}

describe("OpenAPI coverage", () => {
  const openapi = loadOpenApi();

  it("maps all supported wrapper paths to valid v2 paths", () => {
    for (const path of SUPPORTED_PATHS) {
      expect(openapi.paths[path], `Missing OpenAPI path ${path}`).toBeDefined();
    }
  });

  it("tracks uncovered v2 paths explicitly", () => {
    const uncovered = Object.keys(openapi.paths)
      .filter((path) => !SUPPORTED_PATHS.includes(path as (typeof SUPPORTED_PATHS)[number]))
      .sort();

    expect(uncovered).toMatchInlineSnapshot(`
      [
        "/animate-character",
        "/animate-with-text",
        "/animate-with-text-v2",
        "/characters/animations",
        "/characters/{character_id}/tags",
        "/characters/{character_id}/zip",
        "/create-1-direction-object",
        "/create-8-direction-object",
        "/create-character-pro",
        "/create-character-state",
        "/create-character-v3",
        "/create-character-with-4-directions",
        "/create-image-pixen",
        "/create-isometric-tile",
        "/create-tiles-pro",
        "/edit-animation-v2",
        "/edit-image",
        "/edit-images-v2",
        "/estimate-skeleton",
        "/generate-8-rotations-v2",
        "/generate-8-rotations-v3",
        "/generate-image-v2",
        "/generate-with-style-v2",
        "/image-to-pixelart",
        "/inpaint",
        "/interpolation-v2",
        "/isometric-tiles",
        "/isometric-tiles/{tile_id}",
        "/llms.txt",
        "/objects/{object_id}/animations",
        "/objects/{object_id}/dismiss-review",
        "/objects/{object_id}/select-frames",
        "/objects/{object_id}/states",
        "/objects/{object_id}/tags",
        "/remove-background",
        "/resize",
        "/tiles-pro/{tile_id}",
        "/tilesets",
        "/tilesets-sidescroller",
        "/tilesets/{tileset_id}",
        "/transfer-outfit-v2",
      ]
    `);
  });

  it("buildGenerateUiV2Request uses only schema-defined top-level keys", () => {
    const payload = buildGenerateUiV2Request({
      description: "pixel panel",
      width: 96,
      height: 48,
      color_palette: "vibrant",
      no_background: true,
      seed: 42,
    });

    const allowed = getSchemaProps(openapi, "/generate-ui-v2");
    for (const key of Object.keys(payload)) {
      if (payload[key as keyof typeof payload] !== undefined) {
        expect(allowed.has(key), `Unexpected key ${key}`).toBe(true);
      }
    }
  });

  it("buildAnimateWithTextV3Request uses only schema-defined top-level keys", () => {
    const payload = buildAnimateWithTextV3Request({
      action: "slash attack",
      reference_image_base64: "ZmFrZQ==",
      last_frame_base64: "ZmFrZTJf",
      frame_count: 8,
      no_background: true,
      seed: 3,
    });

    const allowed = getSchemaProps(openapi, "/animate-with-text-v3");
    for (const key of Object.keys(payload)) {
      if (payload[key as keyof typeof payload] !== undefined) {
        expect(allowed.has(key), `Unexpected key ${key}`).toBe(true);
      }
    }
  });

  it("buildAnimateWithSkeletonRequest uses only schema-defined top-level keys", () => {
    const payload = buildAnimateWithSkeletonRequest({
      width: 64,
      height: 64,
      reference_image_base64: "ZmFrZQ==",
      seed: 7,
      view: "side",
      direction: "east",
    });

    const allowed = getSchemaProps(openapi, "/animate-with-skeleton");
    for (const key of Object.keys(payload)) {
      if (payload[key as keyof typeof payload] !== undefined) {
        expect(allowed.has(key), `Unexpected key ${key}`).toBe(true);
      }
    }
  });
});
