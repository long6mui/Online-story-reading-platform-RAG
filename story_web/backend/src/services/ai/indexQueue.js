const { AiIndexJob, Story, Chapter } = require("../../models");

const queueIndexJob = async (entityType, entityId, action = "upsert", transaction) => {
  if (!["story", "chapter"].includes(entityType) || !Number.isInteger(Number(entityId))) return null;
  const existing = await AiIndexJob.findOne({
    where: {
      entity_type: entityType,
      entity_id: Number(entityId),
      status: "pending",
    },
    order: [["id", "DESC"]],
    transaction,
  });
  if (existing) {
    if (existing.action !== action) {
      await existing.update({ action }, { transaction });
    }
    return existing;
  }
  return AiIndexJob.create({
    entity_type: entityType,
    entity_id: Number(entityId),
    action,
    status: "pending",
  }, { transaction });
};

const queueFullRebuild = async () => {
  const [stories, chapters, pending] = await Promise.all([
    Story.findAll({ where: { deleted_at: null }, attributes: ["id"] }),
    Chapter.findAll({ where: { deleted_at: null }, attributes: ["id"] }),
    AiIndexJob.findAll({ where: { status: "pending" }, attributes: ["entity_type", "entity_id"] }),
  ]);
  const existing = new Set(pending.map((job) => `${job.entity_type}:${job.entity_id}`));
  const jobs = [
    ...stories.map((story) => ({ entity_type: "story", entity_id: story.id, action: "upsert", status: "pending" })),
    ...chapters.map((chapter) => ({ entity_type: "chapter", entity_id: chapter.id, action: "upsert", status: "pending" })),
  ].filter((job) => !existing.has(`${job.entity_type}:${job.entity_id}`));
  for (let index = 0; index < jobs.length; index += 500) {
    await AiIndexJob.bulkCreate(jobs.slice(index, index + 500));
  }
  return {
    stories: jobs.filter((job) => job.entity_type === "story").length,
    chapters: jobs.filter((job) => job.entity_type === "chapter").length,
  };
};

module.exports = { queueIndexJob, queueFullRebuild };
