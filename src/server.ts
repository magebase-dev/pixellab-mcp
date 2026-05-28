import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { pathToFileURL } from "node:url";
import { z } from "zod";

type Base64Image = { base64: string; format?: string; type?: string };

type HttpMethod = "GET" | "POST";

export const SUPPORTED_PATHS = [
  "/create-image-pixflux",
  "/create-image-bitforge",
  "/generate-ui-v2",
  "/animate-with-text-v3",
  "/animate-with-skeleton",
  "/rotate",
  "/inpaint-v3",
  "/create-character-with-8-directions",
  "/map-objects",
  "/create-tileset",
  "/create-tileset-sidescroller",
  "/balance",
  "/background-jobs/{job_id}",
  "/characters",
  "/characters/{character_id}",
  "/objects",
  "/objects/{object_id}",
] as const;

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

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  const parsed = text ? JSON.parse(text) : {};

  if (!response.ok) {
    const detail = typeof parsed === "object" && parsed !== null ? parsed : { error: text };
    throw new Error(JSON.stringify({ status: response.status, detail }));
  }

  return parsed;
}

function contentFromImages(images: Base64Image[] | undefined) {
  if (!images || images.length === 0) {
    return [];
  }

  return images.map((image, index) => {
    const mimeType = image.type?.startsWith("image/")
      ? image.type
      : image.format === "jpeg"
        ? "image/jpeg"
        : image.format === "webp"
          ? "image/webp"
          : "image/png";

    return {
      type: "image" as const,
      data: image.base64.replace(/^data:[^;]+;base64,/, ""),
      mimeType,
      _meta: { index },
    };
  });
}

function textResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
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
    first_frame: { base64: reference_image_base64, format: "png" },
    last_frame: last_frame_base64 ? { base64: last_frame_base64, format: "png" } : undefined,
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
    reference_image: { base64: reference_image_base64, format: "png" },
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
  "animate_with_text",
  "Create an animation from a reference frame and a text action description.",
  {
    action: z.string().min(1),
    reference_image_base64: z.string().min(1),
    last_frame_base64: z.string().min(1).optional(),
    frame_count: evenFrameCount.optional(),
    no_background: z.boolean().optional(),
    seed: z.number().int().nonnegative().optional(),
  },
  async ({ action, reference_image_base64, last_frame_base64, frame_count, no_background, seed }) => {
    const data = await pixellabRequest(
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
    return textResult(data);
  }
);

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
  },
  async ({ width, height, reference_image_base64, seed, view, direction }) => {
    const data = await pixellabRequest(
      "/animate-with-skeleton",
      buildAnimateWithSkeletonRequest({ width, height, reference_image_base64, seed, view, direction })
    );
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
      from_image: { base64: reference_image_base64, format: "png" },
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
      inpainting_image: { image: { base64: image_base64, format: "png" }, size: { width, height } },
      mask_image: { image: { base64: mask_base64, format: "png" }, size: { width, height } },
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
