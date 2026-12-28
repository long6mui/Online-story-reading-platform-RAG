module.exports = (user) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  role: user.role,
  useravatar: user.useravatar || null,
  mustChangePassword: Boolean(user.must_change_password),
});
