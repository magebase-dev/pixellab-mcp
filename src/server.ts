import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { pathToFileURL, fileURLToPath } from "node:url";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { z } from "zod";

type Base64Image = { base64: string; format?: string; type?: string; width?: number; height?: number };

type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

const DEFAULT_SHARED_STYLE_DNA =
  process.env.PIXELLAB_STYLE_DNA ??
  "ACT1_CYBERMYSTIC_SHARED_V3: unified silhouette grammar, locked palette discipline, shared lighting model, shared dithering cadence, shared outline thickness, and consistent readability framing";

const AUTO_APPEND_STYLE_DNA = process.env.PIXELLAB_AUTO_STYLE_DNA === "true";

export const SUPPORTED_PATHS = [
  "/animate-character",
  "/animate-with-text",
  "/animate-with-text-v2",
  "/create-image-pixflux",
  "/create-image-pixen",
  "/create-image-bitforge",
  "/generate-image-v2",
  "/generate-with-style-v2",
  "/generate-ui-v2",
  "/image-to-pixelart",
  "/remove-background",
  "/resize",
  "/edit-image",
  "/edit-images-v2",
  "/inpaint",
  "/inpaint-v3",
  "/animate-with-text-v3",
  "/animate-with-skeleton",
  "/interpolation-v2",
  "/edit-animation-v2",
  "/rotate",
  "/estimate-skeleton",
  "/transfer-outfit-v2",
  "/create-character-v3",
  "/create-character-pro",
  "/create-character-state",
  "/create-character-with-4-directions",
  "/create-character-with-8-directions",
  "/create-1-direction-object",
  "/create-8-direction-object",
  "/map-objects",
  "/create-isometric-tile",
  "/isometric-tiles",
  "/isometric-tiles/{tile_id}",
  "/create-tiles-pro",
  "/tiles-pro/{tile_id}",
  "/create-tileset",
  "/tilesets",
  "/create-tileset-sidescroller",
  "/tilesets-sidescroller",
  "/tilesets/{tileset_id}",
  "/generate-8-rotations-v2",
  "/generate-8-rotations-v3",
  "/balance",
  "/llms.txt",
  "/background-jobs/{job_id}",
  "/characters",
  "/characters/animations",
  "/characters/{character_id}",
  "/characters/{character_id}/tags",
  "/characters/{character_id}/zip",
  "/objects",
  "/objects/{object_id}",
  "/objects/{object_id}/animations",
  "/objects/{object_id}/dismiss-review",
  "/objects/{object_id}/select-frames",
  "/objects/{object_id}/states",
  "/objects/{object_id}/tags",
] as const;

const OPENAPI_ROUTE_METHODS = [
  { path: "/animate-character", method: "POST" },
  { path: "/animate-with-skeleton", method: "POST" },
  { path: "/animate-with-text", method: "POST" },
  { path: "/animate-with-text-v2", method: "POST" },
  { path: "/animate-with-text-v3", method: "POST" },
  { path: "/background-jobs/{job_id}", method: "GET" },
  { path: "/balance", method: "GET" },
  { path: "/characters/animations", method: "POST" },
  { path: "/characters/{character_id}", method: "DELETE" },
  { path: "/characters/{character_id}", method: "GET" },
  { path: "/characters/{character_id}/tags", method: "PATCH" },
  { path: "/characters/{character_id}/zip", method: "GET" },
  { path: "/characters", method: "GET" },
  { path: "/create-1-direction-object", method: "POST" },
  { path: "/create-8-direction-object", method: "POST" },
  { path: "/create-character-pro", method: "POST" },
  { path: "/create-character-state", method: "POST" },
  { path: "/create-character-v3", method: "POST" },
  { path: "/create-character-with-4-directions", method: "POST" },
  { path: "/create-character-with-8-directions", method: "POST" },
  { path: "/create-image-bitforge", method: "POST" },
  { path: "/create-image-pixen", method: "POST" },
  { path: "/create-image-pixflux", method: "POST" },
  { path: "/create-isometric-tile", method: "POST" },
  { path: "/create-tiles-pro", method: "POST" },
  { path: "/create-tileset", method: "POST" },
  { path: "/create-tileset-sidescroller", method: "POST" },
  { path: "/edit-animation-v2", method: "POST" },
  { path: "/edit-image", method: "POST" },
  { path: "/edit-images-v2", method: "POST" },
  { path: "/estimate-skeleton", method: "POST" },
  { path: "/generate-8-rotations-v2", method: "POST" },
  { path: "/generate-8-rotations-v3", method: "POST" },
  { path: "/generate-image-v2", method: "POST" },
  { path: "/generate-ui-v2", method: "POST" },
  { path: "/generate-with-style-v2", method: "POST" },
  { path: "/image-to-pixelart", method: "POST" },
  { path: "/inpaint", method: "POST" },
  { path: "/inpaint-v3", method: "POST" },
  { path: "/interpolation-v2", method: "POST" },
  { path: "/isometric-tiles", method: "GET" },
  { path: "/isometric-tiles/{tile_id}", method: "GET" },
  { path: "/llms.txt", method: "GET" },
  { path: "/map-objects", method: "POST" },
  { path: "/objects", method: "GET" },
  { path: "/objects/{object_id}/animations", method: "POST" },
  { path: "/objects/{object_id}", method: "DELETE" },
  { path: "/objects/{object_id}/dismiss-review", method: "POST" },
  { path: "/objects/{object_id}", method: "GET" },
  { path: "/objects/{object_id}/select-frames", method: "POST" },
  { path: "/objects/{object_id}/states", method: "POST" },
  { path: "/objects/{object_id}/tags", method: "PATCH" },
  { path: "/remove-background", method: "POST" },
  { path: "/resize", method: "POST" },
  { path: "/rotate", method: "POST" },
  { path: "/tilesets", method: "GET" },
  { path: "/tilesets", method: "POST" },
  { path: "/tilesets-sidescroller", method: "POST" },
  { path: "/tilesets/{tileset_id}", method: "GET" },
  { path: "/tiles-pro/{tile_id}", method: "GET" },
  { path: "/transfer-outfit-v2", method: "POST" },
] as const;

function loadEnvFile() {
  if (process.env.PIXELLAB_API_KEY) {
    return;
  }

  const candidates = [
    join(process.cwd(), ".env"),
    join(dirname(fileURLToPath(import.meta.url)), "..", ".env"),
  ];

  for (const envPath of candidates) {
    if (!existsSync(envPath)) {
      continue;
    }

    const content = readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.length === 0 || line.startsWith("#")) {
        continue;
      }

      const idx = line.indexOf("=");
      if (idx <= 0) {
        continue;
      }

      const key = line.slice(0, idx).trim();
      let value = line.slice(idx + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }

      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

loadEnvFile();

const apiKey = process.env.PIXELLAB_API_KEY;
const baseUrl = process.env.PIXELLAB_BASE_URL ?? "https://api.pixellab.ai/v2";

const server = new McpServer({
  name: "pixellab-local",
  version: "1.0.0",
});

async function pixellabRequest(path: string, body?: unknown, method: HttpMethod = "POST") {
  if (!apiKey) {
    throw new Error("PIXELLAB_API_KEY is required");
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const withStyle = (value: string) =>
    value.includes("Style DNA:") ? value : `${value} Style DNA: ${DEFAULT_SHARED_STYLE_DNA}`;

  const applySharedStyle = (payload: unknown): unknown => {
    if (!AUTO_APPEND_STYLE_DNA) {
      return payload;
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return payload;
    }

    const copy: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    const styleFields = ["description", "lower_description", "upper_description", "transition_description"];
    for (const key of styleFields) {
      const value = copy[key];
      if (typeof value === "string" && value.trim().length > 0) {
        copy[key] = withStyle(value);
      }
    }
    return copy;
  };

  const maxAttempts = 4;
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const payload = body === undefined ? undefined : applySharedStyle(body);
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      });

      const text = await response.text();
      const contentType = response.headers.get("content-type") ?? "";
      let parsed: unknown = {};
      if (text.length > 0) {
        if (contentType.includes("application/json")) {
          try {
            parsed = JSON.parse(text);
          } catch {
            parsed = { raw: text };
          }
        } else {
          parsed = text;
        }
      }

      if (!response.ok) {
        const detail = typeof parsed === "object" && parsed !== null ? parsed : { error: String(parsed || text) };
        const detailText = JSON.stringify(detail).toLowerCase();
        const retryable =
          response.status === 429 ||
          response.status >= 500 ||
          detailText.includes("memory") ||
          detailText.includes("allocation") ||
          detailText.includes("temporar");

        if (retryable && attempt < maxAttempts) {
          await sleep(700 * attempt);
          continue;
        }

        throw new Error(JSON.stringify({ status: response.status, detail }));
      }

      return parsed;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (attempt < maxAttempts) {
        await sleep(700 * attempt);
        continue;
      }
    }
  }

  throw lastError ?? new Error("Unknown PixelLab request failure");
}

function collectBase64Frames(value: unknown, results: string[]) {
  if (!value) {
    return;
  }
  if (typeof value === "object") {
    if (Array.isArray(value)) {
      for (const item of value) {
        collectBase64Frames(item, results);
      }
      return;
    }
    const objectValue = value as Record<string, unknown>;
    const base64 = objectValue.base64;
    const type = objectValue.type;
    const width = objectValue.width;
    const height = objectValue.height;
    if (typeof base64 === "string" && base64.length > 0) {
      if (type === "rgba_bytes" && typeof width === "number" && typeof height === "number") {
        const pngBase64 = rgbaBytesToPngBase64(base64, width, height);
        if (pngBase64) {
          results.push(pngBase64);
        }
      } else {
        results.push(base64.replace(/^data:[^;]+;base64,/, ""));
      }
    }
    for (const nested of Object.values(objectValue)) {
      collectBase64Frames(nested, results);
    }
  }
}

function rgbaBytesToPngBase64(rawRgbaBase64: string, width: number, height: number): string | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return null;
  }

  const tempDir = mkdtempSync(join(tmpdir(), "pixellab-rgba-"));
  const inputPath = join(tempDir, "in.rgba.b64");
  const outputPath = join(tempDir, "out.png");

  try {
    writeFileSync(inputPath, rawRgbaBase64.replace(/^data:[^;]+;base64,/, ""), "utf8");
    const py = `
import base64, sys
from PIL import Image

inp, outp, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
raw_b64 = open(inp, 'r', encoding='utf-8').read().strip()
raw = base64.b64decode(raw_b64)
expected = w * h * 4
if len(raw) != expected:
    raise SystemExit(2)
img = Image.frombytes('RGBA', (w, h), raw)
img.save(outp, format='PNG')
`;

    const result = spawnSync("python3", ["-c", py, inputPath, outputPath, String(width), String(height)], {
      encoding: "utf8",
    });

    if (result.status !== 0 || !existsSync(outputPath)) {
      return null;
    }

    return readFileSync(outputPath).toString("base64");
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function collectFrameUrls(value: unknown, results: string[]) {
  if (!value) {
    return;
  }
  if (typeof value === "string") {
    const looksLikeImageUrl = /^https?:\/\/\S+\.(png|jpg|jpeg|webp)(\?|$)/i.test(value);
    if (looksLikeImageUrl) {
      results.push(value);
    }
    return;
  }
  if (typeof value === "object") {
    if (Array.isArray(value)) {
      for (const item of value) {
        collectFrameUrls(item, results);
      }
      return;
    }
    for (const nested of Object.values(value as Record<string, unknown>)) {
      collectFrameUrls(nested, results);
    }
  }
}

async function waitForBackgroundJobCompletion(jobId: string, maxPollSeconds: number) {
  const start = Date.now();
  let latest: unknown = null;
  while ((Date.now() - start) / 1000 < maxPollSeconds) {
    latest = await pixellabRequest(`/background-jobs/${encodeURIComponent(jobId)}`, undefined, "GET");
    const status = String((latest as Record<string, unknown>)?.status ?? "").toLowerCase();
    if (["completed", "failed", "error", "cancelled"].includes(status)) {
      return latest;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return latest;
}

async function buildGifFromAnimationPayload(data: unknown) {
  const frames: string[] = [];
  collectBase64Frames(data, frames);

  if (frames.length < 2) {
    const urls: string[] = [];
    collectFrameUrls(data, urls);
    for (const url of urls.slice(0, 32)) {
      try {
        const response = await fetch(url);
        if (!response.ok) {
          continue;
        }
        const arrayBuffer = await response.arrayBuffer();
        frames.push(Buffer.from(arrayBuffer).toString("base64"));
      } catch {
        // ignore single-frame fetch failures
      }
    }
  }

  if (frames.length < 2) {
    return null;
  }

  const tempDir = mkdtempSync(join(tmpdir(), "pixellab-gif-"));
  const framesPath = join(tempDir, "frames.json");
  const outputPath = join(tempDir, "animation.gif");

  writeFileSync(framesPath, JSON.stringify(frames));
  const py = `
import base64, io, json, sys
from PIL import Image

frames_path = sys.argv[1]
output_path = sys.argv[2]
with open(frames_path, 'r', encoding='utf-8') as f:
    arr = json.load(f)

images = []
for b in arr:
    raw = base64.b64decode(b)
    img = Image.open(io.BytesIO(raw)).convert('RGBA')
    images.append(img)

if len(images) < 2:
    raise SystemExit(2)

images[0].save(output_path, format='GIF', save_all=True, append_images=images[1:], duration=90, loop=0, disposal=2)
`;

  const result = spawnSync("python3", ["-c", py, framesPath, outputPath], { encoding: "utf8" });
  if (result.status !== 0 || !existsSync(outputPath)) {
    rmSync(tempDir, { recursive: true, force: true });
    return null;
  }

  const gifBase64 = readFileSync(outputPath).toString("base64");
  rmSync(tempDir, { recursive: true, force: true });
  return gifBase64;
}

function contentFromImages(images: Base64Image[] | undefined) {
  if (!images || images.length === 0) {
    return [];
  }

  return images.map((image, index) => {
    let data = image.base64.replace(/^data:[^;]+;base64,/, "");

    if (image.type === "rgba_bytes" && typeof image.width === "number" && typeof image.height === "number") {
      const converted = rgbaBytesToPngBase64(data, image.width, image.height);
      if (converted) {
        data = converted;
      }
    }

    const mimeType = image.type?.startsWith("image/")
      ? image.type
      : image.type === "rgba_bytes"
        ? "image/png"
      : image.format === "jpeg"
        ? "image/jpeg"
        : image.format === "webp"
          ? "image/webp"
          : "image/png";

    return {
      type: "image" as const,
      data,
      mimeType,
      _meta: { index },
    };
  });
}

function textResult(data: unknown) {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return {
    content: [{ type: "text" as const, text }],
  };
}

function imageResult(data: any) {
  const images = Array.isArray(data?.images) ? data.images : data?.image ? [data.image] : [];
  const content = contentFromImages(images);
  return {
    content: content.length > 0 ? content : [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

export function buildGenerateUiV2Request(params: {
  description: string;
  width?: number;
  height?: number;
  color_palette?: string;
  no_background?: boolean;
  seed?: number;
}) {
  const { description, width, height, color_palette, no_background, seed } = params;
  if ((width === undefined) !== (height === undefined)) {
    throw new Error("width and height must be provided together");
  }

  return {
    description,
    image_size: width && height ? { width, height } : undefined,
    color_palette,
    no_background,
    seed,
  };
}

export function buildAnimateWithTextV3Request(params: {
  action: string;
  reference_image_base64: string;
  last_frame_base64?: string;
  frame_count?: number;
  no_background?: boolean;
  seed?: number;
}) {
  const { action, reference_image_base64, last_frame_base64, frame_count, no_background, seed } = params;

  return {
    first_frame: { type: "base64", base64: reference_image_base64, format: "png" },
    last_frame: last_frame_base64 ? { type: "base64", base64: last_frame_base64, format: "png" } : undefined,
    action,
    frame_count,
    no_background,
    seed,
  };
}

export function buildAnimateWithSkeletonRequest(params: {
  width: number;
  height: number;
  reference_image_base64: string;
  seed?: number;
  view?: "low top-down" | "high top-down" | "side";
  direction?: "south" | "east" | "west" | "north" | "south-east" | "south-west" | "north-east" | "north-west";
}) {
  const { width, height, reference_image_base64, seed, view, direction } = params;

  return {
    image_size: { width, height },
    reference_image: { type: "base64", base64: reference_image_base64, format: "png" },
    seed,
    view,
    direction,
  };
}

const evenFrameCount = z.number().int().min(4).max(16).refine((value) => value % 2 === 0, {
  message: "frame_count must be even",
});

server.tool(
  "generate_image_pixflux",
  "Create pixel art from a text description using PixelLab Pixflux.",
  {
    description: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ description, width, height, no_background, seed }) => {
    const data = await pixellabRequest("/create-image-pixflux", {
      description,
      image_size: { width, height },
      no_background: no_background ?? true,
      seed,
    });
    return imageResult(data);
  }
);

server.tool(
  "generate_image_bitforge",
  "Create pixel art with style guidance using PixelLab Bitforge.",
  {
    description: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
    style_strength: z.number().optional(),
  },
  async ({ description, width, height, no_background, seed, style_strength }) => {
    const data = await pixellabRequest("/create-image-bitforge", {
      description,
      image_size: { width, height },
      no_background: no_background ?? true,
      seed,
      style_strength,
    });
    return imageResult(data);
  }
);

server.tool(
  "generate_ui_element",
  "Create a pixel art UI element, such as a button, badge, chip, or panel.",
  {
    description: z.string().min(1),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    color_palette: z.string().optional(),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ description, width, height, color_palette, no_background, seed }) => {
    const data = await pixellabRequest(
      "/generate-ui-v2",
      buildGenerateUiV2Request({ description, width, height, color_palette, no_background, seed })
    );
    return textResult(data);
  }
);

server.tool(
  "animate_with_text_v3",
  "Create an animation from a reference frame and a text action description using v3 endpoint.",
  {
    action: z.string().min(1),
    reference_image_base64: z.string().min(1),
    last_frame_base64: z.string().min(1).optional(),
    frame_count: evenFrameCount.optional(),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
    create_gif: z.boolean().optional(),
    poll_background_job: z.boolean().optional(),
    max_poll_seconds: z.number().int().positive().max(600).optional(),
  },
  async ({ action, reference_image_base64, last_frame_base64, frame_count, no_background, seed, create_gif, poll_background_job, max_poll_seconds }) => {
    const initial = await pixellabRequest(
      "/animate-with-text-v3",
      buildAnimateWithTextV3Request({
        action,
        reference_image_base64,
        last_frame_base64,
        frame_count,
        no_background,
        seed,
      })
    );

    let data = initial;
    const backgroundJobId = (initial as Record<string, unknown>)?.background_job_id;
    if (poll_background_job !== false && typeof backgroundJobId === "string" && backgroundJobId.length > 0) {
      const jobData = await waitForBackgroundJobCompletion(backgroundJobId, max_poll_seconds ?? 180);
      if (jobData) {
        data = jobData;
      }
    }

    if (create_gif !== false) {
      const gifBase64 = await buildGifFromAnimationPayload(data);
      if (gifBase64) {
        return {
          content: [
            { type: "image" as const, data: gifBase64, mimeType: "image/gif" },
            { type: "text" as const, text: JSON.stringify(data, null, 2) },
          ],
        };
      }
    }

    return textResult(data);
  }
);

function parseJsonInput(raw: string | undefined, fieldName: string) {
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${fieldName} must be valid JSON`);
  }
}

function resolvePathTemplate(pathTemplate: string, input: Record<string, unknown>, pathParams: string[]) {
  let resolvedPath = pathTemplate;
  for (const paramName of pathParams) {
    const value = input[paramName];
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Missing required path parameter: ${paramName}`);
    }
    resolvedPath = resolvedPath.replace(`{${paramName}}`, encodeURIComponent(value));
  }
  return resolvedPath;
}

function routeToolName(method: HttpMethod, path: string) {
  return `route_${method.toLowerCase()}_${path
    .replace(/^\//, "")
    .replace(/[{}]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")}`;
}

function registerOpenApiRouteTools() {
  for (const route of OPENAPI_ROUTE_METHODS) {
    const pathParams = [...route.path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]);
    const schema: Record<string, z.ZodTypeAny> = {};

    for (const paramName of pathParams) {
      schema[paramName] = z.string().min(1);
    }

    schema.query_json = z.string().optional();
    if (route.method !== "GET") {
      schema.payload_json = z.string().optional();
    }

    const toolName = routeToolName(route.method, route.path);
    const description = `OpenAPI route passthrough for ${route.method} ${route.path}`;

    server.tool(toolName, description, schema, async (input: Record<string, unknown>) => {
      const resolvedPath = resolvePathTemplate(route.path, input, pathParams);
      const query = parseJsonInput(input.query_json as string | undefined, "query_json");
      const payload = parseJsonInput(input.payload_json as string | undefined, "payload_json");

      let requestPath = resolvedPath;
      if (query && typeof query === "object" && !Array.isArray(query)) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
          if (value !== undefined && value !== null) {
            params.append(key, String(value));
          }
        }
        const queryString = params.toString();
        if (queryString.length > 0) {
          requestPath += `?${queryString}`;
        }
      }

      const data = await pixellabRequest(requestPath, payload, route.method as HttpMethod);
      return imageResult(data);
    });
  }
}

registerOpenApiRouteTools();

server.tool(
  "animate_with_skeleton",
  "Create animation frames from a reference image and optional skeleton guidance.",
  {
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    reference_image_base64: z.string().min(1),
    seed: z.number().int().nonnegative().optional(),
    view: z.enum(["low top-down", "high top-down", "side"]).optional(),
    direction: z.enum(["south", "east", "west", "north", "south-east", "south-west", "north-east", "north-west"]).optional(),
    create_gif: z.boolean().optional(),
  },
  async ({ width, height, reference_image_base64, seed, view, direction, create_gif }) => {
    const data = await pixellabRequest(
      "/animate-with-skeleton",
      buildAnimateWithSkeletonRequest({ width, height, reference_image_base64, seed, view, direction })
    );

    if (create_gif !== false) {
      const gifBase64 = await buildGifFromAnimationPayload(data);
      if (gifBase64) {
        return {
          content: [
            { type: "image" as const, data: gifBase64, mimeType: "image/gif" },
            { type: "text" as const, text: JSON.stringify(data, null, 2) },
          ],
        };
      }
    }

    return textResult(data);
  }
);

server.tool(
  "rotate_image",
  "Rotate an object or character image to another direction.",
  {
    reference_image_base64: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    from_view: z.enum(["side", "low top-down", "high top-down"]).optional(),
    to_view: z.enum(["side", "low top-down", "high top-down"]).optional(),
    from_direction: z.enum(["south", "east", "west", "north", "south-east", "south-west", "north-east", "north-west"]).optional(),
    to_direction: z.enum(["south", "east", "west", "north", "south-east", "south-west", "north-east", "north-west"]).optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ reference_image_base64, width, height, from_view, to_view, from_direction, to_direction, seed }) => {
    const data = await pixellabRequest("/rotate", {
      image_size: { width, height },
      from_image: { type: "base64", base64: reference_image_base64, format: "png" },
      from_view,
      to_view,
      from_direction,
      to_direction,
      seed,
    });
    return imageResult(data);
  }
);

server.tool(
  "inpaint_image",
  "Inpaint or edit an existing pixel art image.",
  {
    description: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    image_base64: z.string().min(1),
    mask_base64: z.string().min(1),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ description, width, height, image_base64, mask_base64, no_background, seed }) => {
    const data = await pixellabRequest("/inpaint-v3", {
      description,
      inpainting_image: { image: { type: "base64", base64: image_base64, format: "png" }, size: { width, height } },
      mask_image: { image: { type: "base64", base64: mask_base64, format: "png" }, size: { width, height } },
      no_background: no_background ?? true,
      seed,
    });
    return textResult(data);
  }
);

server.tool(
  "create_character_8dir",
  "Create a character with 8 directional rotations.",
  {
    description: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    view: z.enum(["low top-down", "high top-down", "side"]).default("low top-down"),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ description, width, height, view, seed }) => {
    const data = await pixellabRequest("/create-character-with-8-directions", {
      description,
      image_size: { width, height },
      view,
      seed,
      mode: "standard",
    });
    return textResult(data);
  }
);

server.tool(
  "create_map_object",
  "Create a transparent map object for use in levels or node screens.",
  {
    description: z.string().min(1),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    view: z.enum(["low top-down", "high top-down", "side"]).default("high top-down"),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ description, width, height, view, seed }) => {
    const data = await pixellabRequest("/map-objects", {
      description,
      image_size: { width, height },
      view,
      seed,
    });
    return textResult(data);
  }
);

server.tool(
  "create_tileset",
  "Create a top-down connected tileset.",
  {
    lower_description: z.string().min(1),
    upper_description: z.string().min(1),
    transition_description: z.string().optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ lower_description, upper_description, transition_description, width, height, seed }) => {
    const data = await pixellabRequest("/create-tileset", {
      lower_description,
      upper_description,
      transition_description: transition_description ?? "",
      tile_size: width && height ? { width, height } : undefined,
      seed,
    });
    return textResult(data);
  }
);

server.tool(
  "create_sidescroller_tileset",
  "Create a sidescroller platform tileset.",
  {
    lower_description: z.string().min(1),
    transition_description: z.string().optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ lower_description, transition_description, width, height, seed }) => {
    const data = await pixellabRequest("/create-tileset-sidescroller", {
      lower_description,
      transition_description: transition_description ?? "",
      tile_size: width && height ? { width, height } : undefined,
      seed,
    });
    return textResult(data);
  }
);

server.tool(
  "get_balance",
  "Fetch the current PixelLab account balance.",
  {},
  async () => textResult(await pixellabRequest("/balance", undefined, "GET"))
);

server.tool(
  "get_background_job",
  "Fetch a background job by job id.",
  {
    job_id: z.string().min(1),
  },
  async ({ job_id }) => textResult(await pixellabRequest(`/background-jobs/${job_id}`, undefined, "GET"))
);

server.tool(
  "get_character",
  "Fetch a created character and its rotation URLs.",
  {
    character_id: z.string().min(1),
  },
  async ({ character_id }) => textResult(await pixellabRequest(`/characters/${character_id}`, undefined, "GET"))
);

server.tool(
  "list_characters",
  "List all created characters.",
  {
    limit: z.number().int().positive().max(100).optional(),
    offset: z.number().int().nonnegative().optional(),
  },
  async ({ limit, offset }) =>
    textResult(await pixellabRequest(`/characters?limit=${limit ?? 50}&offset=${offset ?? 0}`, undefined, "GET"))
);

server.tool(
  "get_object",
  "Fetch a created object and its rotation URLs.",
  {
    object_id: z.string().min(1),
  },
  async ({ object_id }) => textResult(await pixellabRequest(`/objects/${object_id}`, undefined, "GET"))
);

server.tool(
  "list_objects",
  "List all created objects.",
  {
    limit: z.number().int().positive().max(100).optional(),
    offset: z.number().int().nonnegative().optional(),
  },
  async ({ limit, offset }) => textResult(await pixellabRequest(`/objects?limit=${limit ?? 50}&offset=${offset ?? 0}`, undefined, "GET"))
);

async function main() {
  await server.connect(new StdioServerTransport());
}

function isDirectExecution() {
  return process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isDirectExecution()) {
  if (!apiKey) {
    console.error("PIXELLAB_API_KEY is required");
  }
  void main();
}
