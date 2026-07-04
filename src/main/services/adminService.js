const crypto = require("crypto");

function createAdminPasswordHash(password, salt = crypto.randomBytes(12).toString("hex")) {
  if (!password) throw new Error("Admin password is required.");
  const digest = crypto.createHash("sha256").update(`${salt}:${password}`).digest("hex");
  return `sha256:${salt}:${digest}`;
}

function verifyAdminPassword(storedHash, password) {
  if (!storedHash || !password) return false;
  const [method, salt, digest] = String(storedHash).split(":");
  if (method !== "sha256" || !salt || !digest) return false;
  return createAdminPasswordHash(password, salt) === storedHash;
}

function setAdminPassword(config, password) {
  return {
    ...config,
    admin: {
      ...(config.admin || {}),
      passwordHash: createAdminPasswordHash(password)
    }
  };
}

module.exports = {
  createAdminPasswordHash,
  setAdminPassword,
  verifyAdminPassword
};
