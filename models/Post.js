const db = require('../config/database');

// Get all posts (with optional like/save for user)
const getAllPosts = (userId = null, callback) => {
  let query = `
    SELECT p.*, 
           (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes
    FROM posts p
    ORDER BY p.timestamp DESC
  `;

  if (userId) {
    query = `
      SELECT p.*, 
             (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
             (SELECT COUNT(*) > 0 FROM post_likes WHERE post_id = p.id AND user_id = ${userId}) AS isLiked,
             (SELECT COUNT(*) > 0 FROM saved_posts WHERE post_id = p.id AND user_id = ${userId}) AS isSaved
      FROM posts p
      ORDER BY p.timestamp DESC
    `;
  }

  db.query(query, (err, results) => {
    if (err) return callback(err);
    const posts = results.map(post => ({
      ...post,
      isLiked: Boolean(post.isLiked),
      isSaved: Boolean(post.isSaved)
    }));
    callback(null, posts);
  });
};

// Get single post
const getPostById = (id, userId = null, callback) => {
  let query = `SELECT * FROM posts WHERE id = ?`;
  if (userId) {
    query = `
      SELECT p.*, 
             (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
             (SELECT COUNT(*) > 0 FROM post_likes WHERE post_id = p.id AND user_id = ${userId}) AS isLiked,
             (SELECT COUNT(*) > 0 FROM saved_posts WHERE post_id = p.id AND user_id = ${userId}) AS isSaved
      FROM posts p
      WHERE p.id = ?
    `;
  }

  db.query(query, [id], (err, results) => {
    if (err) return callback(err);
    if (!results.length) return callback(null, null);
    const post = {
      ...results[0],
      isLiked: Boolean(results[0].isLiked),
      isSaved: Boolean(results[0].isSaved)
    };
    callback(null, post);
  });
};

// Create a post
const createPost = (postData, callback) => {
  const { title, content, author, image, category } = postData;
  const query = 'INSERT INTO posts (title, content, author, image, category) VALUES (?, ?, ?, ?, ?)';
  db.query(query, [title, content, author, image, category], (err, results) => {
    if (err) return callback(err);
    callback(null, { id: results.insertId, ...postData });
  });
};

// Update a post
const updatePost = (id, postData, callback) => {
  const { title, content, author, image, category } = postData;
  const query = 'UPDATE posts SET title = ?, content = ?, author = ?, image = ?, category = ? WHERE id = ?';
  db.query(query, [title, content, author, image, category, id], (err, results) => {
    if (err) return callback(err);
    callback(null, { id, ...postData });
  });
};

// Delete a post
const deletePost = (id, callback) => {
  const query = 'DELETE FROM posts WHERE id = ?';
  db.query(query, [id], (err) => {
    if (err) return callback(err);
    callback(null, { message: 'Post deleted successfully' });
  });
};

// Save a post
const savePostForUser = (userId, postId, callback) => {
  const query = 'INSERT INTO saved_posts (user_id, post_id) VALUES (?, ?)';
  db.query(query, [userId, postId], (err, results) => {
    if (err) return callback(err);
    callback(null, { id: results.insertId, user_id: userId, post_id: postId });
  });
};

// Unsave a post
const unsavePostForUser = (userId, postId, callback) => {
  const query = 'DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?';
  db.query(query, [userId, postId], (err) => {
    if (err) return callback(err);
    callback(null, { message: 'Post unsaved successfully' });
  });
};

// Get saved posts
const getSavedPostsForUser = (userId, callback) => {
  const query = `
    SELECT p.* FROM posts p
    INNER JOIN saved_posts sp ON p.id = sp.post_id
    WHERE sp.user_id = ?
    ORDER BY sp.saved_at DESC
  `;
  db.query(query, [userId], (err, results) => callback(err, results));
};

// Check if post is saved
const isPostSavedByUser = (userId, postId, callback) => {
  const query = 'SELECT COUNT(*) as count FROM saved_posts WHERE user_id = ? AND post_id = ?';
  db.query(query, [userId, postId], (err, results) => {
    if (err) return callback(err);
    callback(null, results[0].count > 0);
  });
};

// Like a post
const likePost = (userId, postId, callback) => {
  const checkQuery = 'SELECT * FROM post_likes WHERE user_id = ? AND post_id = ?';
  db.query(checkQuery, [userId, postId], (err, results) => {
    if (err) return callback(err);
    if (results.length > 0) return callback(new Error('Already liked'));

    const insertQuery = 'INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)';
    db.query(insertQuery, [userId, postId], (err) => {
      if (err) return callback(err);
      callback(null, { message: 'Post liked successfully' });
    });
  });
};

// Unlike a post
const unlikePost = (userId, postId, callback) => {
  const deleteQuery = 'DELETE FROM post_likes WHERE user_id = ? AND post_id = ?';
  db.query(deleteQuery, [userId, postId], (err, results) => {
    if (err) return callback(err);
    if (results.affectedRows === 0) return callback(new Error('Like not found'));
    callback(null, { message: 'Post unliked successfully' });
  });
};

// Check if liked
const isPostLikedByUser = (userId, postId, callback) => {
  const query = 'SELECT COUNT(*) as count FROM post_likes WHERE user_id = ? AND post_id = ?';
  db.query(query, [userId, postId], (err, results) => {
    if (err) return callback(err);
    callback(null, results[0].count > 0);
  });
};

module.exports = {
  getAllPosts,
  getPostById,
  createPost,
  updatePost,
  deletePost,
  savePostForUser,
  unsavePostForUser,
  getSavedPostsForUser,
  isPostSavedByUser,
  likePost,
  unlikePost,
  isPostLikedByUser
};
