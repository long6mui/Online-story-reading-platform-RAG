exports.canManageStory = (user, story) => Boolean(
  user && story && (user.role === "admin" || story.uploader_id === user.id),
);
