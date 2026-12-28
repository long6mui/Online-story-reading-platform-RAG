const fs = require("fs");
const { StoryImportJob, Story, User } = require("../models");
const catchAsync = require("../utils/catchAsync");
const AppError = require("../utils/AppError");
const { canManageStory } = require("../utils/authorization");
const { cleanText, validateStatus } = require("../utils/validation");
const { runBookUpload } = require("../utils/epubUpload");
const { inspectBook } = require("../services/imports/epubParser");
const { rollbackImportJob } = require("../services/imports/importWorker");
const { parseJsonValue } = require("../utils/jsonValue");
const { repairFilename } = require("../utils/textNormalization");

const ownedJob = async (id, user) => StoryImportJob.findOne({
  where: user.role === "admin" ? { id } : { id, user_id: user.id },
});

const serializeJob = (job) => ({
  id: job.id,
  storyId: job.story_id,
  mode: job.mode,
  status: job.status,
  originalName: job.original_name,
  sourceFormat: job.source_format,
  phase: job.phase,
  preview: parseJsonValue(job.preview, {}),
  options: parseJsonValue(job.options, {}),
  totalChapters: job.total_chapters,
  parsedChapters: job.parsed_chapters,
  processedChapters: job.processed_chapters,
  skippedChapters: job.skipped_chapters,
  heartbeatAt: job.heartbeat_at,
  startedAt: job.started_at,
  attempts: job.attempts,
  createdStory: job.created_story,
  warnings: parseJsonValue(job.warnings, []),
  errorCode: job.error_code,
  lastError: job.last_error,
  createdAt: job.created_at,
  updatedAt: job.updated_at,
});

exports.inspectEpub = catchAsync(async (req, res, next) => {
  try {
    await runBookUpload(req, res);
  } catch (error) {
    return next(new AppError(error.message, 400));
  }
  if (!req.file) return next(new AppError("Cần chọn file EPUB, TXT hoặc 7z", 400));

  const job = await StoryImportJob.create({
    user_id: req.user.id,
    mode: "create",
    status: "inspecting",
    phase: "inspecting",
    original_name: repairFilename(req.file.originalname),
    file_path: req.file.path,
    heartbeat_at: new Date(),
  });
  try {
    const inspected = await inspectBook(req.file.path);
    await job.update({
      status: "preview",
      phase: "ready",
      source_format: inspected.sourceFormat,
      preview: inspected.preview,
      total_chapters: inspected.preview.chapterCount,
      parsed_chapters: inspected.preview.chapterCount,
      warnings: inspected.skipped.slice(0, 100),
      heartbeat_at: new Date(),
    });
    return res.status(201).json(serializeJob(job));
  } catch (error) {
    await job.update({
      status: "failed",
      phase: "failed",
      error_code: error.code || "IMPORT_INSPECT_FAILED",
      last_error: String(error.message || error),
      heartbeat_at: new Date(),
    });
    return next(new AppError(`${error.message} (job #${job.id} đã được giữ để thử lại)`, 400));
  }
});

exports.getJobs = catchAsync(async (req, res) => {
  const jobs = await StoryImportJob.findAll({
    where: req.user.role === "admin" ? {} : { user_id: req.user.id },
    order: [["created_at", "DESC"]],
    limit: 50,
  });
  res.json(jobs.map(serializeJob));
});

exports.getJob = catchAsync(async (req, res, next) => {
  const job = await ownedJob(req.params.id, req.user);
  if (!job) return next(new AppError("Import job not found", 404));
  return res.json(serializeJob(job));
});

exports.startJob = catchAsync(async (req, res, next) => {
  const job = await ownedJob(req.params.id, req.user);
  if (!job) return next(new AppError("Import job not found", 404));
  const preview = parseJsonValue(job.preview, {});
  if (!["preview", "failed"].includes(job.status) || !preview.chapterCount) {
    return next(new AppError("Import job cannot be started", 409));
  }
  const mode = req.body.mode === "append" ? "append" : "create";
  let storyId = null;
  if (mode === "append") {
    storyId = Number(req.body.storyId);
    const story = await Story.findOne({ where: { id: storyId, deleted_at: null } });
    if (!story) return next(new AppError("Target story not found", 404));
    if (!canManageStory(req.user, story)) return next(new AppError("You cannot append to this story", 403));
  }
  const status = cleanText(req.body.status) || "Hoàn thành";
  if (!validateStatus(status)) return next(new AppError("Invalid story status", 400));
  let ownerId = req.user.id;
  if (req.user.role === "admin" && req.body.ownerId) {
    const owner = await User.findOne({ where: { id: Number(req.body.ownerId), role: ["admin", "author"], deleted_at: null } });
    if (!owner) return next(new AppError("Invalid story owner", 400));
    ownerId = owner.id;
  }
  const types = Array.isArray(req.body.types)
    ? req.body.types.map(cleanText).filter(Boolean).slice(0, 20)
    : String(req.body.types || "").split(",").map(cleanText).filter(Boolean).slice(0, 20);

  await job.update({
    mode,
    story_id: storyId,
    status: "pending",
    phase: "waiting",
    worker_id: null,
    heartbeat_at: null,
    attempts: 0,
    error_code: null,
    last_error: null,
    options: {
      storyname: cleanText(req.body.storyname),
      author: cleanText(req.body.author),
      content: cleanText(req.body.content),
      types,
      status,
      ownerId,
    },
  });
  return res.status(202).json(serializeJob(job));
});

exports.retryJob = catchAsync(async (req, res, next) => {
  const job = await ownedJob(req.params.id, req.user);
  if (!job) return next(new AppError("Import job not found", 404));
  if (job.status !== "failed") return next(new AppError("Only failed imports can be retried", 409));
  const preview = parseJsonValue(job.preview, {});
  if (!preview.chapterCount) {
    try {
      const inspected = await inspectBook(job.file_path);
      await job.update({
        status: "preview",
        phase: "ready",
        source_format: inspected.sourceFormat,
        preview: inspected.preview,
        total_chapters: inspected.preview.chapterCount,
        parsed_chapters: inspected.preview.chapterCount,
        warnings: inspected.skipped.slice(0, 100),
        attempts: 0,
        error_code: null,
        last_error: null,
        heartbeat_at: new Date(),
      });
      return res.json(serializeJob(job));
    } catch (error) {
      await job.update({ error_code: error.code || "IMPORT_INSPECT_FAILED", last_error: String(error.message || error) });
      return next(new AppError(error.message, 400));
    }
  }
  await job.update({
    status: "pending",
    phase: "waiting",
    attempts: 0,
    worker_id: null,
    heartbeat_at: null,
    error_code: null,
    last_error: null,
  });
  return res.status(202).json(serializeJob(job));
});

exports.rollbackJob = catchAsync(async (req, res, next) => {
  const job = await ownedJob(req.params.id, req.user);
  if (!job) return next(new AppError("Import job not found", 404));
  if (!["completed", "failed"].includes(job.status)) return next(new AppError("Import job cannot be rolled back", 409));
  return res.json(serializeJob(await rollbackImportJob(job)));
});

exports.deleteJob = catchAsync(async (req, res, next) => {
  const job = await ownedJob(req.params.id, req.user);
  if (!job) return next(new AppError("Import job not found", 404));
  if (["processing", "completed"].includes(job.status)) {
    return next(new AppError("Rollback or wait for the import before deleting this job", 409));
  }
  await fs.promises.unlink(job.file_path).catch(() => {});
  await job.destroy();
  return res.status(204).end();
});

exports.serializeJob = serializeJob;
