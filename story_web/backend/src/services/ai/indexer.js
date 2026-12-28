const { Story, Chapter, Type, Status, AiIndexJob } = require("../../models");
const { chunkText, contentHash, stablePointId, stripHtml } = require("./text");
const { embedDocuments } = require("./ollamaClient");
const qdrant = require("./qdrantClient");

const batch = (items, size) => {
  const result = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
};

const storyPayload = (story) => {
  const types = (story.types || []).map((type) => type.story_type);
  const status = story.status?.story_status || null;
  const text = stripHtml([
    `Tên truyện: ${story.storyname}`,
    `Tác giả: ${story.author}`,
    `Thể loại: ${types.join(", ")}`,
    `Trạng thái: ${status || "Không rõ"}`,
    `Mô tả: ${story.content}`,
  ].join("\n")).slice(0, 12000);
  return {
    text,
    payload: {
      sourceType: "story",
      storyId: story.id,
      storyName: story.storyname,
      author: story.author,
      types,
      status,
      text,
      contentHash: contentHash(text),
    },
  };
};

const indexStory = async (storyId) => {
  const story = await Story.findOne({
    where: { id: storyId, deleted_at: null },
    include: [
      { model: Type, as: "types", where: { deleted_at: null }, required: false },
      { model: Status, as: "status", where: { deleted_at: null }, required: false },
    ],
  });
  if (!story) return qdrant.deleteByFilter({ must: [{ key: "storyId", match: { value: storyId } }] });
  const document = storyPayload(story);
  const [vector] = await embedDocuments([document.text]);
  await qdrant.deleteByFilter({
    must: [
      { key: "storyId", match: { value: story.id } },
      { key: "sourceType", match: { value: "story" } },
    ],
  });
  return qdrant.upsertPoints([{ id: stablePointId("story", story.id), vector, payload: document.payload }]);
};

const indexChapter = async (chapterId) => {
  const chapter = await Chapter.findOne({
    where: { id: chapterId, deleted_at: null },
    include: [{ model: Story, as: "story", where: { deleted_at: null }, required: true }],
  });
  if (!chapter) {
    return qdrant.deleteByFilter({ must: [{ key: "chapterId", match: { value: chapterId } }] });
  }
  const chunks = chunkText(chapter.content);
  await qdrant.deleteByFilter({ must: [{ key: "chapterId", match: { value: chapter.id } }] });
  for (const group of batch(chunks.map((text, chunkIndex) => ({ text, chunkIndex })), 32)) {
    const vectors = await embedDocuments(group.map((item) => item.text));
    await qdrant.upsertPoints(group.map((item, index) => ({
      id: stablePointId("chapter", chapter.id, item.chunkIndex),
      vector: vectors[index],
      payload: {
        sourceType: "chapter",
        storyId: chapter.story.id,
        storyName: chapter.story.storyname,
        chapterId: chapter.id,
        chapterNum: chapter.chapternum,
        chapterName: chapter.chaptername,
        chunkIndex: item.chunkIndex,
        text: item.text,
        contentHash: contentHash(item.text),
      },
    })));
  }
  return { chunks: chunks.length };
};

const deleteEntity = (entityType, entityId) => qdrant.deleteByFilter({
  must: [{ key: entityType === "story" ? "storyId" : "chapterId", match: { value: entityId } }],
});

const processJob = async (job) => {
  if (job.action === "delete") return deleteEntity(job.entity_type, job.entity_id);
  return job.entity_type === "story" ? indexStory(job.entity_id) : indexChapter(job.entity_id);
};

const processNextJob = async () => {
  const job = await AiIndexJob.findOne({
    where: { status: "pending" },
    order: [["created_at", "ASC"], ["id", "ASC"]],
  });
  if (!job) return null;
  await job.update({ status: "processing", attempts: job.attempts + 1, last_error: null });
  try {
    const result = await processJob(job);
    await job.update({ status: "completed", processed_at: new Date(), last_error: null });
    return { job, result };
  } catch (error) {
    await job.update({
      status: job.attempts >= 3 ? "failed" : "pending",
      last_error: String(error.message || error).slice(0, 4000),
    });
    throw error;
  }
};

const processPendingJobs = async ({ limit = Infinity, continueOnError = false } = {}) => {
  let processed = 0;
  let failed = 0;
  while (processed + failed < limit) {
    try {
      const result = await processNextJob();
      if (!result) break;
      processed += 1;
    } catch (error) {
      failed += 1;
      if (!continueOnError) throw error;
    }
  }
  return { processed, failed };
};

module.exports = { storyPayload, indexStory, indexChapter, processNextJob, processPendingJobs };
