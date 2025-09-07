// backend/routes/ai.js
const express = require("express");
const router = express.Router();
const fetch = require("node-fetch");

router.post("/query", async (req, res) => {
  const { query } = req.body;

  if (!query) {
    return res.status(400).json({ error: "Query is required" });
  }

  try {
    const openaiRes = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.REACT_APP_OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-3.5-turbo",
        messages: [{ role: "user", content: query }],
      }),
    });

    const data = await openaiRes.json();

    if (data.error) {
      console.error("OpenAI Error:", data.error);
      return res.status(500).json({ response: "AI request failed." });
    }

    res.json({ response: data.choices[0].message.content });
  } catch (error) {
    console.error("Server Error:", error);
    res.status(500).json({ response: "Something went wrong." });
  }
});

module.exports = router;

