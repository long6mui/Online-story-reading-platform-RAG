const sequelize = require("../config/database");
const catchAsync = require("../utils/catchAsync");
const { toSlug } = require("../utils/constants");

exports.getCategories = catchAsync(async (req, res) => {
  const [rows] = await sequelize.query(`
    SELECT t.story_type AS name, COUNT(DISTINCT t.story_id) AS storyCount
    FROM type t
    INNER JOIN story s ON s.id = t.story_id
    WHERE t.deleted_at IS NULL AND s.deleted_at IS NULL
    GROUP BY t.story_type
    ORDER BY storyCount DESC, name ASC
  `);
  res.json({
    items: rows.map((row) => ({
      name: row.name,
      slug: toSlug(row.name),
      storyCount: Number(row.storyCount),
    })),
  });
});
