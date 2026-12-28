
// Import từng model
const Story = require("./Story");
const Type = require("./Type");
const Chapter = require("./Chapter");
const User = require("./User");
const Comment = require("./Comment");
const Favorites = require("./Favorites");
const ReadingHistory = require("./ReadingHistory");
const Status = require("./Status");
const Ratings = require("./Ratings");
const AiChatSession = require("./AiChatSession");
const AiChatMessage = require("./AiChatMessage");
const AiIndexJob = require("./AiIndexJob");
const StoryDailyMetric = require("./StoryDailyMetric");
const StoryImportJob = require("./StoryImportJob");

Story.hasMany(Type, { foreignKey: "story_id", as: "types", onDelete: "CASCADE" });
Type.belongsTo(Story, { foreignKey: "story_id", as: "story" });

Story.hasMany(Chapter, { foreignKey: 'story_id', as: 'chapters', onDelete: 'CASCADE' });
Chapter.belongsTo(Story, { foreignKey: 'story_id', as: "story" });
Story.belongsTo(User, { foreignKey: "uploader_id", as: "uploader" });
User.hasMany(Story, { foreignKey: "uploader_id", as: "uploadedStories" });

ReadingHistory.belongsTo(Chapter, { foreignKey: 'chapter_id', as: 'chapter' });
ReadingHistory.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
User.hasMany(ReadingHistory, { foreignKey: 'user_id', as: 'readingHistories' });
Chapter.hasMany(ReadingHistory, { foreignKey: 'chapter_id', as: 'readingHistories' });

Favorites.belongsTo(User, { foreignKey: "user_id", as: "user" });
Favorites.belongsTo(Story, { foreignKey: "story_id", as: "story" });
User.hasMany(Favorites, { foreignKey: "user_id", as: "favorites" });
Story.hasMany(Favorites, { foreignKey: "story_id", as: "favorites" });

Ratings.belongsTo(User, { foreignKey: "user_id", as: "user" });
Ratings.belongsTo(Story, { foreignKey: "story_id", as: "story" });
User.hasMany(Ratings, { foreignKey: "user_id", as: "ratings" });
Story.hasMany(Ratings, { foreignKey: "story_id", as: "ratings" });

Status.belongsTo(Story, { foreignKey: "story_id", as: "story" });
Story.hasOne(Status, { foreignKey: "story_id", as: "status", onDelete: "CASCADE" });

Comment.belongsTo(User, { foreignKey: "user_id", as: "user" });
Comment.belongsTo(Story, { foreignKey: "story_id", as: "story" });
User.hasMany(Comment, { foreignKey: "user_id", as: "comments" });
Story.hasMany(Comment, { foreignKey: "story_id", as: "comments" });

AiChatSession.belongsTo(User, { foreignKey: "user_id", as: "user" });
User.hasMany(AiChatSession, { foreignKey: "user_id", as: "aiChatSessions" });
AiChatMessage.belongsTo(AiChatSession, { foreignKey: "session_id", as: "session" });
AiChatSession.hasMany(AiChatMessage, { foreignKey: "session_id", as: "messages", onDelete: "CASCADE" });

Story.hasMany(StoryDailyMetric, { foreignKey: "story_id", as: "dailyMetrics", onDelete: "CASCADE" });
StoryDailyMetric.belongsTo(Story, { foreignKey: "story_id", as: "story" });
StoryImportJob.belongsTo(User, { foreignKey: "user_id", as: "user" });
StoryImportJob.belongsTo(Story, { foreignKey: "story_id", as: "story" });
User.hasMany(StoryImportJob, { foreignKey: "user_id", as: "storyImportJobs" });
StoryImportJob.hasMany(Chapter, { foreignKey: "import_job_id", as: "importedChapters" });
Chapter.belongsTo(StoryImportJob, { foreignKey: "import_job_id", as: "importJob" });

module.exports = {
    Story,
    Type,
    Chapter,
    User,
    Comment,
    Favorites,
    ReadingHistory,
    Status,
    Ratings,
    AiChatSession,
    AiChatMessage,
    AiIndexJob,
    StoryDailyMetric,
    StoryImportJob,
};
