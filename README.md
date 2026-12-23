# 天翼云 Seedance NewAPI 渠道插件

插件文件为 `plugin.js`，基于 `byaiden_ark` 的原生渠道插件接口适配天翼云 Seedance。

- 渠道 Key `carvak_ctyun_media`
- 默认 Base URL `https://ai.ctaigw.cn`
- 创建任务 `POST /v1/contents/generations/tasks`
- 查询任务 `GET /v1/contents/generations/tasks/{task_id}`
- 模型 `cdance2.5-0807`、`cdance2.0-fast-0807`、`cdance2.0-mini-0807`、`cdance2.0-0807`
- 上游认证使用渠道 API Key 的 Bearer 头

导入后在 NewAPI 渠道中选择该插件，Base URL 保持默认值，Key 填天翼云应用密钥。插件支持原生 `POST /v1/contents/generations/tasks` 和 NewAPI OpenAI 视频入口。Seedance 视频 `content` 会保留 `text`、`image_url`、`video_url`、`audio_url`、`role` 和官方控制参数，媒体引用支持 `https://`、`data:` 与 `asset://` 原样透传。

`cdance2.5-0807` 支持 480p、720p、1080p、4k，时长 4–30 秒或 `-1`。官方 Seedance 2.5 扩展字段包括 `omni_reference_task_type`、`output_format`、`draft`、`service_tier`、`execution_expires_after`、`priority` 和 `safety_identifier`。插件不替上游判断素材是否可访问，天翼云返回的错误会继续透传。

OpenAI 视频入口会把 `image`、`images`、`image_url`、`input_reference`、`video`、`videos`、`video_url`、`audio`、`audios`、`audio_url` 的字符串、数组和 `{url}` 对象统一映射到 `content`，并去除 `req.content` 与 `metadata.content` 的完全重复项。媒体引用保留 `https://`、`data:` 和 `asset://` 原值。未在官方请求体中确认的 `asset_id` / `asset_ids` 会被拒绝，避免泄漏为上游顶层字段。

Seedance 2.5 缺省 `duration` 按 `-1` 组装，首帧/首尾帧与 `reference_*` 素材不允许混用。视频编辑任务要求 `ratio=adaptive` 和 `duration=-1`，尺寸字符串必须是已知分辨率或严格的 `WxH` 形式。

验证命令：

```powershell
node --check plugin.js
node plugin.test.mjs
```

