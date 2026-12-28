const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Op } = require("sequelize");
const sequelize = require("../../config/database");
const {
  StoryImportJob, Story, Chapter, Type, Status, AiIndexJob,
} = require("../../models");
const { prepareBook } = require("./epubParser");
const { normalizeImportedText } = require("../../utils/textNormalization");
const { parseJsonValue } = require("../../utils/jsonValue");

const STALE_AFTER_MS = 2 * 60 * 1000;
const MAX_ATTEMPTS = 3;
const MAX_BATCH_CHAPTERS = 25;
const coverDir = path.join(__dirname, "..", "..", "uploads", "story-covers");
fs.mkdirSync(coverDir, { recursive: true });

const errorCode = (error) => error?.code || (
  /packet|max_allowed_packet/i.test(String(error?.message)) ? "IMPORT_CHAPTER_TOO_LARGE" : "IMPORT_WORKER_ERROR"
);

const writeCover = async (cover) => {
  if (!cover?.buffer) return null;
  const extension = [".jpg", ".jpeg", ".png", ".webp"].includes(cover.extension) ? cover.extension : ".jpg";
  const filename = `${Date.now()}-${crypto.randomUUID()}${extension}`;
  await fs.promises.writeFile(path.join(coverDir, filename), cover.buffer);
  return `/uploads/story-covers/${filename}`;
};

const queueImportedIndexJobs = async (storyId, chapterIds) => {
  const jobs = [
    { entity_type: "story", entity_id: storyId, action: "upsert", status: "pending" },
    ...chapterIds.map((id) => ({ entity_type: "chapter", entity_id: id, action: "upsert", status: "pending" })),
  ];
  for (let index = 0; index < jobs.length; index += 500) {
    await AiIndexJob.bulkCreate(jobs.slice(index, index + 500));
  }
};

const claimNextJob = async (workerId) => sequelize.transaction(async (transaction) => {
  const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
  const job = await StoryImportJob.findOne({
    where: {
      attempts: { [Op.lt]: MAX_ATTEMPTS },
      [Op.or]: [
        { status: "pending" },
        {
          status: "processing",
          [Op.or]: [{ heartbeat_at: null }, { heartbeat_at: { [Op.lt]: staleBefore } }],
        },
      ],
    },
    order: [["created_at", "ASC"]],
    transaction,
    lock: transaction.LOCK.UPDATE,
    skipLocked: true,
  });
  if (!job) return null;
  const now = new Date();
  await job.update({
    status: "processing",
    phase: "parsing",
    worker_id: workerId,
    heartbeat_at: now,
    started_at: job.started_at || now,
    attempts: Number(job.attempts || 0) + 1,
    error_code: null,
    last_error: null,
  }, { transaction });
  return job;
});

const heartbeat = async (job, updates = {}) => {
  const [changed] = await StoryImportJob.update({
    ...updates,
    heartbeat_at: new Date(),
  }, {
    where: { id: job.id, worker_id: job.worker_id, status: "processing" },
  });
  if (!changed) {
    const error = new Error(`Import job ${job.id} lost its worker lease`);
    error.code = "IMPORT_LEASE_LOST";
    throw error;
  }
};

const getPacketLimits = async () => {
  const [[row]] = await sequelize.query("SELECT @@max_allowed_packet AS maxAllowedPacket");
  const maxAllowedPacket = Number(row.maxAllowedPacket || 1024 * 1024);
  return {
    maxAllowedPacket,
    safeBatchBytes: Math.max(64 * 1024, Math.floor(maxAllowedPacket * 0.4)),
    maxChapterBytes: Math.max(64 * 1024, Math.floor(maxAllowedPacket * 0.8)),
  };
};

const chapterBytes = (chapter) => Buffer.byteLength(
  `${chapter.chaptername || ""}${chapter.content || ""}`,
  "utf8",
) + 2048;

const createStoryForJob = async (job, prepared, options) => {
  const image = await writeCover(prepared.cover);
  return sequelize.transaction(async (transaction) => {
    const story = await Story.create({
      uploader_id: Number(options.ownerId || job.user_id),
      storyname: normalizeImportedText(options.storyname || prepared.metadata.title),
      author: normalizeImportedText(options.author || prepared.metadata.author),
      content: normalizeImportedText(options.content || prepared.metadata.description),
      image,
    }, { transaction });
    const types = Array.isArray(options.types) && options.types.length ? options.types : ["Khác"];
    await Type.bulkCreate([...new Set(types.map((item) => normalizeImportedText(String(item).trim())).filter(Boolean))]
      .map((storyType) => ({ story_id: story.id, story_type: storyType })), { transaction });
    await Status.create({
      story_id: story.id,
      story_status: options.status || "Hoàn thành",
    }, { transaction });
    await job.update({ story_id: story.id, created_story: true }, { transaction });
    return story;
  });
};

const insertBatch = async (job, storyId, batch) => {
  if (!batch.length) return [];
  return Chapter.bulkCreate(batch.map((chapter) => ({
    story_id: storyId,
    chapternum: chapter.chapternum,
    chaptername: normalizeImportedText(chapter.chaptername),
    content: normalizeImportedText(chapter.content),
    import_job_id: job.id,
  })));
};

const processClaimedJob = async (job) => {
  let prepared;
  let parsingHeartbeat;
  try {
    parsingHeartbeat = setInterval(() => {
      StoryImportJob.update({ heartbeat_at: new Date() }, {
        where: { id: job.id, worker_id: job.worker_id, status: "processing" },
      }).catch(() => {});
    }, 30000);
    prepared = await prepareBook(job.file_path, { sourceFormat: job.source_format || undefined });
    clearInterval(parsingHeartbeat);
    parsingHeartbeat = null;
    if (job.mode === "create") {
      prepared.descriptors.forEach((descriptor, index) => {
        descriptor.chapternum = index + 1;
      });
    }
    await heartbeat(job, {
      source_format: prepared.sourceFormat,
      phase: "creating-story",
      preview: {
        title: prepared.metadata.title,
        author: prepared.metadata.author,
        chapterCount: prepared.descriptors.length,
        firstChapter: prepared.descriptors[0].title,
        lastChapter: prepared.descriptors[prepared.descriptors.length - 1].title,
        hasCover: Boolean(prepared.cover),
        sourceFormat: prepared.sourceFormat,
        innerFormat: prepared.innerFormat,
        skippedItems: prepared.skipped.slice(0, 100),
        skippedCount: prepared.skipped.length,
      },
      parsed_chapters: prepared.descriptors.length,
      total_chapters: prepared.descriptors.length,
      skipped_chapters: prepared.skipped.length,
      warnings: prepared.skipped.slice(0, 100),
    });
    const options = parseJsonValue(job.options, {});
    let story = job.story_id ? await Story.findOne({ where: { id: job.story_id, deleted_at: null } }) : null;
    if (job.mode === "create" && !story) story = await createStoryForJob(job, prepared, options);
    if (!story) {
      const error = new Error("Truyện đích không tồn tại");
      error.code = "IMPORT_TARGET_STORY_MISSING";
      throw error;
    }

    const existing = await Chapter.findAll({
      where: { story_id: story.id, deleted_at: null },
      attributes: ["id", "chapternum", "import_job_id"],
      raw: true,
    });
    if (job.mode === "append") {
      const usesSourceNumbers = prepared.descriptors.every((descriptor) => (
        descriptor.sourceNumber && Number(descriptor.chapternum) === Number(descriptor.sourceNumber)
      ));
      if (!usesSourceNumbers) {
        const maxExisting = existing.reduce((max, chapter) => Math.max(max, Number(chapter.chapternum) || 0), 0);
        prepared.descriptors.forEach((descriptor, index) => {
          descriptor.chapternum = maxExisting + index + 1;
        });
      }
    }
    const existingNumbers = new Set(existing.map((chapter) => Number(chapter.chapternum)));
    const importedByJob = existing.filter((chapter) => Number(chapter.import_job_id) === Number(job.id));
    const importedNumbers = new Set(importedByJob.map((chapter) => Number(chapter.chapternum)));
    const importedIds = importedByJob.map((chapter) => chapter.id);
    let processed = importedByJob.length;
    let skipped = 0;
    const { safeBatchBytes, maxChapterBytes, maxAllowedPacket } = await getPacketLimits();
    let batch = [];
    let batchBytes = 0;

    const flush = async (parsedCount) => {
      if (!batch.length) return;
      const inserted = await insertBatch(job, story.id, batch);
      inserted.forEach((chapter) => {
        existingNumbers.add(Number(chapter.chapternum));
        importedIds.push(chapter.id);
      });
      processed += inserted.length;
      batch = [];
      batchBytes = 0;
      await heartbeat(job, {
        phase: "importing",
        parsed_chapters: parsedCount,
        processed_chapters: processed,
        skipped_chapters: skipped,
      });
    };

    await heartbeat(job, { phase: "importing", processed_chapters: processed, skipped_chapters: skipped });
    for (let index = 0; index < prepared.descriptors.length; index += 1) {
      const descriptor = prepared.descriptors[index];
      if (existingNumbers.has(Number(descriptor.chapternum))) {
        if (!importedNumbers.has(Number(descriptor.chapternum))) skipped += 1;
        if ((index + 1) % 50 === 0) {
          await heartbeat(job, { parsed_chapters: index + 1, processed_chapters: processed, skipped_chapters: skipped });
        }
        continue;
      }
      const chapter = await prepared.readChapter(descriptor);
      const bytes = chapterBytes(chapter);
      if (bytes > maxChapterBytes) {
        const error = new Error(
          `Chương ${chapter.chapternum} có ${bytes} byte, vượt giới hạn an toàn của MariaDB (${maxAllowedPacket} byte). Hãy tăng max_allowed_packet.`,
        );
        error.code = "IMPORT_CHAPTER_TOO_LARGE";
        throw error;
      }
      if (batch.length && (batch.length >= MAX_BATCH_CHAPTERS || batchBytes + bytes > safeBatchBytes)) {
        await flush(index);
      }
      batch.push(chapter);
      batchBytes += bytes;
      if (batch.length >= MAX_BATCH_CHAPTERS || batchBytes >= safeBatchBytes) await flush(index + 1);
    }
    await flush(prepared.descriptors.length);

    await heartbeat(job, { phase: "indexing", processed_chapters: processed, skipped_chapters: skipped });
    await queueImportedIndexJobs(story.id, importedIds);
    await StoryImportJob.update({
      status: "completed",
      phase: "completed",
      total_chapters: prepared.descriptors.length,
      parsed_chapters: prepared.descriptors.length,
      processed_chapters: processed,
      skipped_chapters: skipped,
      result: { importedChapterCount: processed },
      processed_at: new Date(),
      heartbeat_at: new Date(),
      worker_id: null,
      error_code: null,
      last_error: null,
    }, { where: { id: job.id, worker_id: job.worker_id } });
    return StoryImportJob.findByPk(job.id);
  } catch (error) {
    const attempts = Number(job.attempts || 1);
    const willRetry = attempts < MAX_ATTEMPTS && errorCode(error) !== "IMPORT_LEASE_LOST";
    await StoryImportJob.update({
      status: willRetry ? "pending" : "failed",
      phase: willRetry ? "waiting-retry" : "failed",
      worker_id: null,
      heartbeat_at: new Date(),
      error_code: errorCode(error),
      last_error: String(error.message || error).slice(0, 65000),
    }, { where: { id: job.id, worker_id: job.worker_id } }).catch(() => {});
    throw error;
  } finally {
    if (parsingHeartbeat) clearInterval(parsingHeartbeat);
    if (prepared) await prepared.cleanup().catch(() => {});
  }
};

const processImportJob = async (jobOrId, workerId = `manual-${process.pid}-${crypto.randomUUID()}`) => {
  let job = typeof jobOrId === "object" ? jobOrId : await StoryImportJob.findByPk(jobOrId);
  if (!job) return null;
  if (job.status !== "processing" || job.worker_id !== workerId) {
    if (!["pending", "failed", "processing"].includes(job.status)) return null;
    const now = new Date();
    await job.update({
      status: "processing",
      phase: "parsing",
      worker_id: workerId,
      heartbeat_at: now,
      started_at: job.started_at || now,
      attempts: Number(job.attempts || 0) + 1,
      error_code: null,
      last_error: null,
    });
    job = await StoryImportJob.findByPk(job.id);
  }
  return processClaimedJob(job);
};

const rollbackImportJob = async (job) => {
  const oldResult = parseJsonValue(job.result, {});
  const oldChapterIds = Array.isArray(oldResult.insertedChapterIds) ? oldResult.insertedChapterIds : [];
  await sequelize.transaction(async (transaction) => {
    await Chapter.update({ deleted_at: new Date() }, {
      where: {
        [Op.or]: [
          { import_job_id: job.id },
          ...(oldChapterIds.length ? [{ id: { [Op.in]: oldChapterIds } }] : []),
        ],
      },
      transaction,
    });
    if (job.created_story && job.story_id) {
      await Story.update({ deleted_at: new Date() }, { where: { id: job.story_id }, transaction });
    }
    await job.update({
      status: "rolled_back",
      phase: "rolled-back",
      worker_id: null,
      processed_at: new Date(),
    }, { transaction });
  });
  return job.reload();
};

module.exports = {
  MAX_ATTEMPTS,
  claimNextJob,
  processClaimedJob,
  processImportJob,
  rollbackImportJob,
  getPacketLimits,
};
