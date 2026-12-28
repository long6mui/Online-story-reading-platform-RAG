const { Story, Chapter, Type, Comment, User, Status } = require("../src/models");

const specifications = [
  { model: Story, name: "story", fields: ["storyname", "author", "content"] },
  { model: Chapter, name: "chapter", fields: ["chaptername", "content"] },
  { model: Type, name: "type", fields: ["story_type"] },
  { model: Status, name: "status", fields: ["story_status"] },
  { model: Comment, name: "comment", fields: ["content"] },
  { model: User, name: "user", fields: ["username"] },
];

module.exports = { specifications };
