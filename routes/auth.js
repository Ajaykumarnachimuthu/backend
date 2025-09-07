const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../config/database");

const router = express.Router();

// ==========================
// LOGIN
// ==========================
router.post("/login", async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res
      .status(400)
      .json({ error: "Username and password are required" });
  }

  try {
    const query = "SELECT * FROM users WHERE username = ?";
    const [results] = await db.query(query, [username]);

    if (results.length === 0) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const user = results[0];

    // Check password
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    // Generate JWT
    const token = jwt.sign(
      { id: user.id, username: user.username },
      process.env.JWT_SECRET || 'fallback_secret',
      { expiresIn: "24h" }
    );

    // Remove email from response
    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name || user.username,
        avatar: user.avatar || "/default-avatar.png",
        bio: user.bio || "",
      },
    });
  } catch (err) {
    console.error("DB error:", err);
    return res.status(500).json({ error: "Database error" });
  }
});

// ==========================
// REGISTER
// ==========================
router.post("/register", async (req, res) => {
  const { username, password, name } = req.body;

  if (!username || !password) {
    return res
      .status(400)
      .json({ error: "Username and password are required" });
  }

  try {
    // Check if username already exists
    const [existingUsers] = await db.query(
      "SELECT id FROM users WHERE username = ?",
      [username]
    );

    if (existingUsers.length > 0) {
      return res.status(400).json({ error: "Username already taken" });
    }

    const hash = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      "INSERT INTO users (username, password_hash, name, avatar, bio) VALUES (?, ?, ?, ?, ?)",
      [username, hash, name || username, "/default-avatar.png", ""]
    );

    const token = jwt.sign(
      { id: result.insertId, username },
      process.env.JWT_SECRET || 'fallback_secret',
      { expiresIn: "24h" }
    );

    res.status(201).json({
      token,
      user: {
        id: result.insertId,
        username: username,
        name: name || username,
        avatar: "/default-avatar.png",
        bio: "",
      },
    });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(500).json({ error: "Registration failed" });
  }
});

module.exports = router;