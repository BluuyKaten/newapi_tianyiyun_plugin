import assert from "node:assert/strict";
import {
  VIDEO_MODELS,
  buildSubmitRequest,
  extractUsage,
  meta,
  native,
  normalizeResolution,
  normalizeVideoReply,
  parseTaskResult,
  protocols,
  videoApi,
  videoProfile,
} from "./plugin.js";

const model = "cdance2.5-0807";
const refs = {
  image1: "https://example.test/image-1.jpg",
  image2: "https://example.test/image-2.jpg",
  video: "asset://video-1",
  audio: "data:audio/mpeg;base64,AAAA",
};

function createBody(extra = {}) {
  return {
    model,
    content: [
      { type: "text", text: "多模态 Seedance 2.5 测试" },
      { type: "image_url", image_url: { url: refs.image1 }, role: "reference_image" },
      { type: "image_url", image_url: { url: refs.image2 }, role: "reference_image" },
      { type: "video_url", video_url: { url: refs.video }, role: "reference_video" },
      { type: "audio_url", audio_url: { url: refs.audio }, role: "reference_audio" },
    ],
    generate_audio: true,
    ratio: "16:9",
    duration: 11,
    resolution: "4k",
    watermark: false,
    omni_reference_task_type: "reference",
    output_format: "mov",
    draft: false,
    service_tier: "default",
    execution_expires_after: 3600,
    priority: 5,
    safety_identifier: "test-user",
    ...extra,
  };
}

function buildVideo(requestBody, overrides = {}) {
  return buildSubmitRequest({
    model,
    upstreamModel: model,
    baseUrl: "https://ai.ctaigw.cn",
    apiKey: "test-key",
    upstream: { kind: "vendor" },
    requestBody,
    originTasks: [],
    ...overrides,
  });
}

// The manifest and runtime must agree on the one confirmed Seedance 2.5 ID.
assert.equal(VIDEO_MODELS[model].maxDuration, 30);
assert(meta.models.includes(model));
assert(!meta.models.includes("seedance2.5"));
assert(meta.routes.some((route) => route.models?.includes(model)));
assert(meta.protocols.some((protocol) => protocol.name === "openai_video" && protocol.models.includes(model)));
assert(meta.usageProfiles.some((profile) => profile.models.includes(model)));
assert.equal(videoApi({ model }), "ark");
assert.equal(videoApi({ upstreamModel: model, model: "unmapped-model" }), "ark");
assert.equal(videoApi({ model: "cdance2.0-0807" }), "ark");
assert.equal(videoProfile({ model }), VIDEO_MODELS[model]);
assert.equal(videoProfile({ upstreamModel: model, model: "unmapped-model" }), VIDEO_MODELS[model]);
assert.equal(normalizeResolution("1024x1024"), "480p");
assert.throws(() => normalizeResolution("not-a-size"), /size must be one of/);

const full = native.createTask({ body: { kind: "json", value: createBody() } });
assert.equal(full.model, model);
assert.equal(full.requestBody.vendorBody.content.length, 5);
assert.equal(full.requestBody.vendorBody.content[3].video_url.url, refs.video);
assert.equal(full.requestBody.vendorBody.content[4].audio_url.url, refs.audio);
assert.equal(full.requestBody.vendorBody.output_format, "mov");
assert.equal(full.requestBody.vendorBody.execution_expires_after, 3600);

const assetMedia = native.createTask({
  body: {
    kind: "json",
    value: createBody({
      content: [
        { type: "text", text: "asset references" },
        { type: "image_url", image_url: { url: "asset://image-1" }, role: "reference_image" },
        { type: "video_url", video_url: { url: "asset://video-1" }, role: "reference_video" },
        { type: "audio_url", audio_url: { url: "asset://audio-1" }, role: "reference_audio" },
      ],
    }),
  },
});
assert.deepEqual(assetMedia.requestBody.vendorBody.content.slice(1).map((item) => item[item.type].url), ["asset://image-1", "asset://video-1", "asset://audio-1"]);

const firstLast = native.createTask({
  body: {
    kind: "json",
    value: {
      model,
      content: [
        { type: "image_url", image_url: { url: refs.image1 }, role: "first_frame" },
        { type: "image_url", image_url: { url: refs.image2 }, role: "last_frame" },
      ],
      ratio: "adaptive",
      duration: 5,
    },
  },
});
assert.equal(firstLast.action, "image_to_video");

const textOnly = native.createTask({
  body: { kind: "json", value: { model, content: [{ type: "text", text: "纯文本" }] } },
});
assert.equal(textOnly.action, "text_to_video");
assert.equal(buildVideo(textOnly.requestBody.vendorBody).body.duration, -1);

const draft = native.createTask({
  body: { kind: "json", value: createBody({ content: [{ type: "draft_task", draft_task: { id: "draft-123" } }], draft: false }) },
});
assert.deepEqual(draft.originTaskIds, ["draft-123"]);

const duplicateImage = { type: "image_url", image_url: { url: refs.image1 }, role: "reference_image" };
const decoded = protocols.openai_video.decodeRequest({
  model,
  body: {
    kind: "json",
    value: {
      prompt: "通过 OpenAI 视频入口保留全部素材",
      content: [duplicateImage],
      metadata: { content: [duplicateImage] },
      image: { url: refs.image2 },
      image_url: "asset://image-2",
      images: ["https://example.test/image-3.jpg"],
      video: { url: refs.video },
      video_url: "https://example.test/video-2.mp4",
      videos: ["asset://video-2"],
      audio: { url: refs.audio },
      audio_url: "https://example.test/audio-2.mp3",
      audios: ["asset://audio-2"],
      duration: 11,
      resolution: "4k",
      ratio: "adaptive",
      generate_audio: true,
      omni_reference_task_type: "reference",
      output_format: "mov",
      future_seedance_parameter: "preserve-me",
    },
  },
});
const submitted = buildVideo(decoded.requestBody);
assert.equal(submitted.url, "https://ai.ctaigw.cn/v1/contents/generations/tasks");
assert.equal(submitted.body.content.filter((item) => item.type === "image_url").length, 4);
assert.equal(submitted.body.content.filter((item) => item.type === "video_url").length, 3);
assert.equal(submitted.body.content.filter((item) => item.type === "audio_url").length, 3);
assert.equal(submitted.body.content.filter((item) => item.type === "text").length, 1);
assert.equal(submitted.body.output_format, "mov");
assert.equal(submitted.body.resolution, "4k");
assert.equal(submitted.body.future_seedance_parameter, "preserve-me");
assert.equal(Object.hasOwn(submitted.body, "videos"), false);
assert.equal(Object.hasOwn(submitted.body, "audios"), false);

assert.throws(
  () => protocols.openai_video.decodeRequest({ model, body: { kind: "json", value: { prompt: "x", asset_id: "asset-1" } } }),
  /asset_id is not supported/
);
assert.throws(
  () => protocols.openai_video.decodeRequest({ model, body: { kind: "json", value: { prompt: "x", seconds: 31 } } }),
  /between 4 and 30/
);
assert.throws(
  () => native.createTask({ body: { kind: "json", value: createBody({ omni_reference_task_type: "edit", ratio: "16:9", duration: 10 }) } }),
  /ratio must be adaptive/
);

const usage = extractUsage({
  model,
  upstreamModel: model,
  requestBody: { content: [{ type: "video_url", video_url: { url: refs.video } }], duration: 5 },
});
assert.equal(usage.video_input, "video");

assert.equal(normalizeVideoReply({ task_id: "ark-task-1", status: "queued" }).id, "ark-task-1");
assert.equal(normalizeVideoReply({ task_id: "ark-task-1", status: "queued" }).status, "queued");
assert.equal(parseTaskResult({ model }, { id: "relay-task", status: "in_progress" }).status, "IN_PROGRESS");
assert.equal(parseTaskResult({ model }, { id: "relay-task", status: "completed" }).status, "SUCCESS");
const renderedVideo = protocols.openai_video.render({}, {
  task_id: "relay-task",
  status: "SUCCESS",
  progress: "100%",
  created_at: 1,
  updated_at: 2,
  data: { status: "succeeded", content: { video_url: "https://example.test/video.mp4", last_frame_url: "https://example.test/frame.jpg" } },
});
assert.equal(renderedVideo.video_url, "https://example.test/video.mp4");
assert.equal(renderedVideo.last_frame_url, "https://example.test/frame.jpg");

// Other media branches still route through their original adapters.
const wan = protocols.openai_video.decodeRequest({ model: "wan3.0-video", body: { kind: "json", value: { prompt: "wan" } } });
assert(buildSubmitRequest({ model: "wan3.0-video", upstreamModel: "wan3.0-video", baseUrl: "https://ai.ctaigw.cn", apiKey: "test-key", upstream: { kind: "vendor" }, requestBody: wan.requestBody, originTasks: [] }).url.includes("video-synthesis"));
const cdance20 = protocols.openai_video.decodeRequest({ model: "cdance2.0-0807", body: { kind: "json", value: { prompt: "seedance 2.0" } } });
assert.equal(buildSubmitRequest({ model: "cdance2.0-0807", upstreamModel: "cdance2.0-0807", baseUrl: "https://ai.ctaigw.cn", apiKey: "test-key", upstream: { kind: "vendor" }, requestBody: cdance20.requestBody, originTasks: [] }).body.duration, 5);
const vidu = protocols.openai_video.decodeRequest({ model: "viduq4-preview", body: { kind: "json", value: { prompt: "vidu", image: "https://example.test/image.jpg" } } });
assert(buildSubmitRequest({ model: "viduq4-preview", upstreamModel: "viduq4-preview", baseUrl: "https://ai.ctaigw.cn", apiKey: "test-key", upstream: { kind: "vendor" }, requestBody: vidu.requestBody, originTasks: [] }).url.includes("/v1/ent/v2/img2video"));
const image = buildSubmitRequest({ model: "doubao-seedream-5.5", upstreamModel: "doubao-seedream-5.5", baseUrl: "https://ai.ctaigw.cn", apiKey: "test-key", upstream: { kind: "vendor" }, requestBody: { model: "doubao-seedream-5.5", prompt: "image", size: "2K" }, originTasks: [] });
assert.equal(image.url, "https://ai.ctaigw.cn/v1/images/generations");

const success = native.taskStatus({}, { task_id: "task-1", status: "SUCCESS", data: { status: "succeeded", content: { video_url: "https://example.test/result.mp4" } } });
assert.equal(success.id, "task-1");
assert.equal(success.status, "succeeded");

const renderedCdance = protocols.openai_video.render({}, {
  task_id: "task-cdance",
  status: "SUCCESS",
  progress: "100%",
  created_at: 1,
  updated_at: 2,
  properties: { origin_model_name: model },
  data: { model, status: "succeeded", content: { video_url: "https://official.example/result.mp4" } },
});
assert.equal(renderedCdance.url, "https://official.example/result.mp4");

const failure = native.taskStatus({}, { task_id: "task-2", status: "FAILURE", fail_reason: "upstream rejected", data: { status: "queued" } });
assert.equal(failure.status, "failed");
assert.deepEqual(failure.error, { code: "InternalServiceError", message: "upstream rejected" });

console.log("plugin multimodal tests passed");
