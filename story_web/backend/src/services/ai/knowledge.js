const { Op } = require("sequelize");
const { Story, Type, Status, Favorites, Ratings, ReadingHistory, Chapter } = require("../../models");
const { embedQuery } = require("./ollamaClient");
const qdrant = require("./qdrantClient");

const normalizeText = (value) => String(value || "").trim().toLocaleLowerCase("vi");
const ignoredTerms = new Set(["gợi", "truyện", "cho", "tôi", "một", "đọc", "tìm", "và", "của", "đã", "đang", "này", "hay", "phù", "hợp", "với", "muốn"]);
const embeddingCache = new Map();
const EMBEDDING_CACHE_TTL_MS = Number(process.env.AI_EMBEDDING_CACHE_TTL_MS) || 10 * 60 * 1000;
const EMBEDDING_CACHE_MAX = Number(process.env.AI_EMBEDDING_CACHE_MAX) || 100;

const cachedQueryEmbedding = (query, signal) => {
  const key = normalizeText(query);
  const cached = embeddingCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    embeddingCache.delete(key);
    embeddingCache.set(key, cached);
    return cached.promise;
  }
  if (cached) embeddingCache.delete(key);
  const promise = embedQuery(query, { signal }).catch((error) => {
    embeddingCache.delete(key);
    throw error;
  });
  embeddingCache.set(key, { promise, expiresAt: Date.now() + EMBEDDING_CACHE_TTL_MS });
  while (embeddingCache.size > EMBEDDING_CACHE_MAX) {
    embeddingCache.delete(embeddingCache.keys().next().value);
  }
  return promise;
};

const sourceFromPayload = (payload = {}) => ({
  storyId: payload.storyId,
  storyName: payload.storyName,
  sourceType: payload.sourceType,
  chapterId: payload.chapterId || null,
  chapterNum: payload.chapterNum || null,
  chapterName: payload.chapterName || null,
  url: payload.sourceType === "chapter"
    ? `/story/${payload.storyId}/chapter/${payload.chapterNum}`
    : `/story/${payload.storyId}`,
});

const lexicalStorySearch = async (query, storyId, limit = 8) => {
  const text = String(query || "").trim();
  const normalizedQuery = normalizeText(text);
  const where = { deleted_at: null };
  if (storyId) where.id = Number(storyId);
  else if (text) {
    const knownTypes = await Type.findAll({
      where: { deleted_at: null },
      attributes: ["story_type"],
      group: ["story_type"],
      raw: true,
    });
    const matchedTypes = knownTypes
      .map((item) => item.story_type)
      .filter((type) => normalizedQuery.includes(normalizeText(type)));
    const terms = [...new Set(normalizedQuery
      .split(/[^\p{L}\p{N}]+/u)
      .filter((term) => term.length >= 3 && !ignoredTerms.has(term)))].slice(0, 6);
    const conditions = [
      { storyname: { [Op.like]: `%${text}%` } },
      { author: { [Op.like]: `%${text}%` } },
      ...terms.flatMap((term) => [
        { storyname: { [Op.like]: `%${term}%` } },
        { author: { [Op.like]: `%${term}%` } },
      ]),
    ];
    if (matchedTypes.length) conditions.push({ "$types.story_type$": { [Op.in]: matchedTypes } });
    where[Op.or] = conditions;
  }
  const stories = await Story.findAll({
    where,
    include: [{ model: Type, as: "types", attributes: ["story_type"], where: { deleted_at: null }, required: false }],
    limit,
    subQuery: false,
    distinct: true,
    order: [["rating", "DESC"], ["num_views", "DESC"]],
  });
  return stories.map((story) => {
    const name = normalizeText(story.storyname);
    const author = normalizeText(story.author);
    const types = story.types.map((type) => type.story_type);
    const exactName = normalizedQuery && name.includes(normalizedQuery);
    const exactAuthor = normalizedQuery && author.includes(normalizedQuery);
    const typeMatch = normalizedQuery && types.some((type) => normalizedQuery.includes(normalizeText(type)));
    return {
      score: exactName ? 1 : exactAuthor ? 0.9 : typeMatch ? 0.8 : 0.55,
      text: `Tên truyện: ${story.storyname}\nTác giả: ${story.author}\nThể loại: ${types.join(", ")}\nMô tả: ${story.content}`,
      source: {
        storyId: story.id,
        storyName: story.storyname,
        sourceType: "story",
        chapterId: null,
        chapterNum: null,
        chapterName: null,
        url: `/story/${story.id}`,
      },
    };
  });
};

const searchStoryKnowledge = async ({ query, storyId, limit = 8, signal }) => {
  const requestedLimit = Math.min(8, limit);
  const [lexicalResults, semanticResults] = await Promise.all([
    lexicalStorySearch(query, storyId, requestedLimit),
    cachedQueryEmbedding(query, signal).then((vector) => {
      const filter = storyId ? { must: [{ key: "storyId", match: { value: Number(storyId) } }] } : undefined;
      return qdrant.searchPoints(vector, { limit: requestedLimit, filter, signal });
    }),
  ]);
  const semantic = semanticResults
    .filter((result) => Number(result.score) >= 0.25)
    .map((result) => ({
      score: result.score,
      text: result.payload.text,
      source: sourceFromPayload(result.payload),
    }));
  return [...new Map([...lexicalResults, ...semantic]
    .sort((a, b) => b.score - a.score)
    .map((item) => [item.source.url, item])).values()].slice(0, requestedLimit);
};

const normalize = (value, max) => Math.min(1, Math.max(0, Number(value || 0) / max));

const scoreRecommendation = ({
  semanticScore = 0,
  lexicalScore = 0,
  typeMatches = 0,
  favorite = false,
  userRating = 0,
  rating = 0,
  numViews = 0,
  numLikes = 0,
}) => (
  semanticScore * 0.45
  + lexicalScore * 0.18
  + Math.min(1, typeMatches / 3) * 0.16
  + (favorite ? 0.08 : 0)
  + normalize(userRating, 5) * 0.05
  + normalize(rating, 5) * 0.09
  + normalize(Math.log10(Number(numViews || 0) + 1), 6) * 0.04
  + normalize(Math.log10(Number(numLikes || 0) + 1), 5) * 0.03
);

const getPreferences = async (userId) => {
  const [favorites, ratings, histories] = await Promise.all([
    Favorites.findAll({ where: { user_id: userId, deleted_at: null }, attributes: ["story_id"] }),
    Ratings.findAll({ where: { user_id: userId, deleted_at: null }, attributes: ["story_id", "rating"] }),
    ReadingHistory.findAll({
      where: { user_id: userId, deleted_at: null },
      include: [{ model: Chapter, as: "chapter", attributes: ["story_id"], required: true }],
      limit: 100,
      order: [["created_at", "DESC"]],
    }),
  ]);
  const favoriteIds = new Set(favorites.map((item) => item.story_id));
  const ratingsByStory = new Map(ratings.map((item) => [item.story_id, item.rating]));
  const preferenceStoryIds = [...new Set([
    ...favoriteIds,
    ...ratings.filter((item) => item.rating >= 4).map((item) => item.story_id),
    ...histories.map((item) => item.chapter.story_id),
  ])];
  const types = preferenceStoryIds.length ? await Type.findAll({
    where: { story_id: { [Op.in]: preferenceStoryIds }, deleted_at: null },
    attributes: ["story_type"],
  }) : [];
  const typeCounts = types.reduce((counts, item) => {
    counts[item.story_type] = (counts[item.story_type] || 0) + 1;
    return counts;
  }, {});
  return { favoriteIds, ratingsByStory, typeCounts };
};

const recommendStories = async ({ userId, query, status, limit = 6, signal }) => {
  let semanticResults = [];
  if (query) {
    const vector = await cachedQueryEmbedding(query, signal);
    semanticResults = await qdrant.searchPoints(vector, {
      limit: 30,
      filter: { must: [{ key: "sourceType", match: { value: "story" } }] },
      signal,
    });
  }
  const semanticByStory = new Map(semanticResults.map((item) => [Number(item.payload.storyId), item.score]));
  const lexicalResults = query ? await lexicalStorySearch(query, null, 30) : [];
  const lexicalByStory = new Map(lexicalResults.map((item) => [Number(item.source.storyId), item.score]));
  const where = { deleted_at: null };
  const candidateIds = [...new Set([...semanticByStory.keys(), ...lexicalByStory.keys()])];
  if (candidateIds.length) where.id = { [Op.in]: candidateIds };
  const stories = await Story.findAll({
    where,
    include: [
      { model: Type, as: "types", where: { deleted_at: null }, required: false },
      { model: Status, as: "status", where: status ? { deleted_at: null, story_status: status } : { deleted_at: null }, required: Boolean(status) },
    ],
    limit: semanticByStory.size ? 30 : 60,
    order: [["rating", "DESC"], ["num_views", "DESC"]],
  });
  const preferences = await getPreferences(userId);
  return stories.map((story) => {
    const types = story.types.map((type) => type.story_type);
    const typeMatches = types.filter((type) => preferences.typeCounts[type]).length;
    const score = scoreRecommendation({
      semanticScore: semanticByStory.get(story.id) || 0,
      lexicalScore: lexicalByStory.get(story.id) || 0,
      typeMatches,
      favorite: preferences.favoriteIds.has(story.id),
      userRating: preferences.ratingsByStory.get(story.id) || 0,
      rating: story.rating,
      numViews: story.num_views,
      numLikes: story.num_likes,
    });
    return {
      storyId: story.id,
      storyName: story.storyname,
      author: story.author,
      types,
      status: story.status?.story_status || null,
      rating: story.rating,
      numViews: story.num_views,
      reasonScore: Number(score.toFixed(4)),
      url: `/story/${story.id}`,
    };
  }).sort((a, b) => b.reasonScore - a.reasonScore).slice(0, Math.min(10, limit));
};

const getStoryDetails = async (storyIds) => Story.findAll({
  where: { id: { [Op.in]: storyIds.map(Number) }, deleted_at: null },
  attributes: ["id", "storyname", "author", "content", "rating", "num_views", "num_likes"],
  include: [
    { model: Type, as: "types", attributes: ["story_type"], where: { deleted_at: null }, required: false },
    { model: Status, as: "status", attributes: ["story_status"], where: { deleted_at: null }, required: false },
  ],
});

module.exports = {
  searchStoryKnowledge,
  recommendStories,
  getStoryDetails,
  scoreRecommendation,
  sourceFromPayload,
  lexicalStorySearch,
  cachedQueryEmbedding,
};
