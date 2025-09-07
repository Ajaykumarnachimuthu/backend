const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// Helper functions for formatting
const formatDate = (timestamp) => {
  const date = new Date(timestamp);
  return date.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  });
};

const formatFollowers = (count) => {
  if (count >= 1000000) {
    return (count / 1000000).toFixed(1) + 'M';
  } else if (count >= 1000) {
    return (count / 1000).toFixed(1) + 'K';
  }
  return count.toString();
};

// GET all posts
router.get('/', optionalAuth, async (req, res) => {
  try {
    let posts;
    
    if (req.user) {
      const query = `
        SELECT p.*, 
               u.username as author_name,
               (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
               (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count,
               EXISTS(SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ?) AS isLiked,
               EXISTS(SELECT 1 FROM saved_posts WHERE post_id = p.id AND user_id = ?) AS isSaved,
               EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
        FROM posts p
        LEFT JOIN users u ON p.author = u.id
        ORDER BY p.timestamp DESC
      `;
      
      const [results] = await db.query(query, [req.user.id, req.user.id, req.user.id]);
      
      posts = results.map(p => ({
        id: p.id,
        title: p.title,
        text: p.content,
        author: p.author_name,
        date: formatDate(p.timestamp),
        category: p.category,
        image: p.image,
        views: p.views,
        likes: p.likes,
        commentsCount: p.comments_count,
        followers: formatFollowers(p.followers_count),
        isLiked: !!p.isLiked,
        isSaved: !!p.isSaved,
        isFollowing: !!p.isFollowing,
        comments: []
      }));
    } else {
      // For non-authenticated users
      const query = `
        SELECT p.*, u.username as author_name,
               (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
               (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count
        FROM posts p
        LEFT JOIN users u ON p.author = u.id
        ORDER BY p.timestamp DESC
      `;
      
      const [results] = await db.query(query);
      
      posts = results.map(p => ({
        id: p.id,
        title: p.title,
        text: p.content,
        author: p.author_name,
        date: formatDate(p.timestamp),
        category: p.category,
        image: p.image,
        views: p.views,
        likes: p.likes,
        commentsCount: p.comments_count,
        followers: formatFollowers(p.followers_count),
        isLiked: false,
        isSaved: false,
        isFollowing: false,
        comments: []
      }));
    }
    
    res.json(posts);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch posts' });
  }
});

// GET single post by ID
router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const postId = req.params.id;
    let query, queryParams;

    // Base query for non-authenticated users
    if (!req.user) {
      query = `
        SELECT p.*, u.username as author_name,
               (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
               (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count
        FROM posts p
        LEFT JOIN users u ON p.author = u.id
        WHERE p.id = ?
      `;
      queryParams = [postId];
    } else {
      // Enhanced query for authenticated users
      query = `
        SELECT p.*, u.username as author_name,
               (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
               (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
               (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count,
               EXISTS(SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ?) AS isLiked,
               EXISTS(SELECT 1 FROM saved_posts WHERE post_id = p.id AND user_id = ?) AS isSaved,
               EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
        FROM posts p
        LEFT JOIN users u ON p.author = u.id
        WHERE p.id = ?
      `;
      queryParams = [req.user.id, req.user.id, req.user.id, postId];
    }

    const [results] = await db.query(query, queryParams);

    if (results.length === 0) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const post = results[0];
    const postResponse = {
      id: post.id,
      title: post.title,
      text: post.content,
      author: post.author_name,
      date: formatDate(post.timestamp),
      category: post.category,
      image: post.image,
      views: post.views,
      likes: post.likes,
      commentsCount: post.comments_count,
      followers: formatFollowers(post.followers_count),
      isLiked: req.user ? !!post.isLiked : false,
      isSaved: req.user ? !!post.isSaved : false,
      isFollowing: req.user ? !!post.isFollowing : false,
      comments: []
    };

    // Increment the view count (non-blocking)
    db.query('UPDATE posts SET views = views + 1 WHERE id = ?', [postId])
      .catch(err => console.error("Failed to increment views:", err));

    res.json(postResponse);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch post' });
  }
});

// CREATE POST
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { title, content, category, image } = req.body;
    if (!title || !content) return res.status(400).json({ error: 'Title and content required' });

    const query = 'INSERT INTO posts (title, content, author, category, image) VALUES (?, ?, ?, ?, ?)';
    const [results] = await db.query(query, [title, content, req.user.id, category || 'General', image || null]);
    
    // Get the newly created post with author name
    const getPostQuery = `
      SELECT p.*, u.username as author_name,
             (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count
      FROM posts p
      LEFT JOIN users u ON p.author = u.id
      WHERE p.id = ?
    `;
    
    const [postResults] = await db.query(getPostQuery, [results.insertId]);
    
    const newPost = {
      id: postResults[0].id,
      title: postResults[0].title,
      text: postResults[0].content,
      author: postResults[0].author_name,
      date: formatDate(postResults[0].timestamp),
      image: postResults[0].image,
      category: postResults[0].category,
      views: postResults[0].views,
      likes: 0,
      commentsCount: 0,
      followers: formatFollowers(postResults[0].followers_count),
      isLiked: false,
      isSaved: false,
      isFollowing: false,
      comments: []
    };
    
    res.status(201).json(newPost);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to create post' });
  }
});

// UPDATE POST
router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { title, content, category, image } = req.body;
    const id = req.params.id;
    
    // First check if user owns the post
    const checkQuery = 'SELECT author FROM posts WHERE id = ?';
    const [checkResults] = await db.query(checkQuery, [id]);
    
    if (!checkResults.length || checkResults[0].author !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized to update this post' });
    }
    
    // Update the post
    const updateQuery = 'UPDATE posts SET title=?, content=?, category=?, image=? WHERE id=?';
    await db.query(updateQuery, [title, content, category, image, id]);
    
    // Get the updated post with author name
    const getPostQuery = `
      SELECT p.*, u.username as author_name,
             (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
             (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count
      FROM posts p
      LEFT JOIN users u ON p.author = u.id
      WHERE p.id = ?
    `;
    
    const [postResults] = await db.query(getPostQuery, [id]);
    
    const updatedPost = {
      id: postResults[0].id,
      title: postResults[0].title,
      text: postResults[0].content,
      author: postResults[0].author_name,
      date: formatDate(postResults[0].timestamp),
      image: postResults[0].image,
      category: postResults[0].category,
      views: postResults[0].views,
      likes: postResults[0].likes,
      commentsCount: postResults[0].comments_count,
      followers: formatFollowers(postResults[0].followers_count),
      isLiked: false,
      isSaved: false,
      isFollowing: false,
      comments: []
    };
    
    res.json(updatedPost);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to update post' });
  }
});

// DELETE POST
router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const id = req.params.id;
    
    // First check if user owns the post
    const checkQuery = 'SELECT author FROM posts WHERE id = ?';
    const [checkResults] = await db.query(checkQuery, [id]);
    
    if (!checkResults.length || checkResults[0].author !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized to delete this post' });
    }
    
    // Delete the post
    await db.query('DELETE FROM posts WHERE id=?', [id]);
    res.json({ message: 'Post deleted successfully' });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to delete post' });
  }
});

// LIKE / UNLIKE
router.post('/:id/like', authenticateToken, async (req, res) => {
  try {
    const { id: postId } = req.params;
    const userId = req.user.id;
    
    // Check if post exists
    const [postResults] = await db.query('SELECT id FROM posts WHERE id = ?', [postId]);
    
    if (!postResults.length) {
      return res.status(404).json({ error: 'Post not found' });
    }
    
    // Check if already liked
    const [likeResults] = await db.query('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?', [postId, userId]);
    
    if (likeResults.length > 0) {
      return res.status(400).json({ error: 'Post already liked' });
    }
    
    // Add like
    await db.query('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)', [postId, userId]);
    res.json({ message: 'Post liked successfully' });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to like post' });
  }
});

router.delete('/:id/like', authenticateToken, async (req, res) => {
  try {
    const { id: postId } = req.params;
    const userId = req.user.id;
    
    const [results] = await db.query('DELETE FROM post_likes WHERE post_id=? AND user_id=?', [postId, userId]);
    
    if (results.affectedRows === 0) {
      return res.status(404).json({ error: 'Like not found' });
    }
    
    res.json({ message: 'Post unliked successfully' });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to unlike post' });
  }
});

// SAVE / UNSAVE
router.post('/:id/save', authenticateToken, async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.user.id;
    
    // Check if post exists
    const [postResults] = await db.query('SELECT id FROM posts WHERE id = ?', [postId]);
    
    if (!postResults.length) {
      return res.status(404).json({ error: 'Post not found' });
    }
    
    // Check if already saved
    const [saveResults] = await db.query('SELECT id FROM saved_posts WHERE post_id = ? AND user_id = ?', [postId, userId]);
    
    if (saveResults.length > 0) {
      return res.status(400).json({ error: 'Post already saved' });
    }
    
    // Save post
    await db.query('INSERT INTO saved_posts (post_id, user_id) VALUES (?, ?)', [postId, userId]);
    res.json({ message: 'Post saved successfully' });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to save post' });
  }
});

router.delete('/:id/save', authenticateToken, async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.user.id;
    
    const [results] = await db.query('DELETE FROM saved_posts WHERE post_id=? AND user_id=?', [postId, userId]);
    
    if (results.affectedRows === 0) {
      return res.status(404).json({ error: 'Saved post not found' });
    }
    
    res.json({ message: 'Post unsaved successfully' });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to unsave post' });
  }
});

// GET user's own posts
router.get('/my-posts', authenticateToken, async (req, res) => {
  try {
    const query = `
      SELECT p.*, 
             u.username as author_name,
             (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
             (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count,
             EXISTS(SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ?) AS isLiked,
             EXISTS(SELECT 1 FROM saved_posts WHERE post_id = p.id AND user_id = ?) AS isSaved,
             EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
      FROM posts p
      LEFT JOIN users u ON p.author = u.id
      WHERE p.author = ?
      ORDER BY p.timestamp DESC
    `;
    
    const [results] = await db.query(query, [req.user.id, req.user.id, req.user.id, req.user.id]);
    
    const posts = results.map(p => ({
      id: p.id,
      title: p.title,
      text: p.content,
      author: p.author_name,
      date: formatDate(p.timestamp),
      category: p.category,
      image: p.image,
      views: p.views,
      likes: p.likes,
      commentsCount: p.comments_count,
      followers: formatFollowers(p.followers_count),
      isLiked: !!p.isLiked,
      isSaved: !!p.isSaved,
      isFollowing: !!p.isFollowing,
      comments: []
    }));
    
    res.json(posts);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch user posts' });
  }
});

// CHECK LIKE STATUS
router.get('/:id/like-status', authenticateToken, async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.user.id;
    
    const [results] = await db.query('SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?', [postId, userId]);
    
    res.json({ isLiked: results.length > 0 });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to check like status' });
  }
});

// CHECK SAVED STATUS
router.get('/:id/saved', authenticateToken, async (req, res) => {
  try {
    const postId = req.params.id;
    const userId = req.user.id;
    
    const [results] = await db.query('SELECT id FROM saved_posts WHERE post_id = ? AND user_id = ?', [postId, userId]);
    
    res.json({ isSaved: results.length > 0 });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to check saved status' });
  }
});

// GET SAVED POSTS
router.get('/saved/all', authenticateToken, async (req, res) => {
  try {
    const query = `
      SELECT p.*, 
             u.username as author_name,
             (SELECT COUNT(*) FROM post_likes WHERE post_id = p.id) AS likes,
             (SELECT COUNT(*) FROM comments WHERE post_id = p.id) AS comments_count,
             (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS followers_count,
             EXISTS(SELECT 1 FROM post_likes WHERE post_id = p.id AND user_id = ?) AS isLiked,
             EXISTS(SELECT 1 FROM saved_posts WHERE post_id = p.id AND user_id = ?) AS isSaved,
             EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
      FROM saved_posts sp
      JOIN posts p ON sp.post_id = p.id
      LEFT JOIN users u ON p.author = u.id
      WHERE sp.user_id = ?
      ORDER BY sp.saved_at DESC
    `;
    
    const [results] = await db.query(query, [req.user.id, req.user.id, req.user.id, req.user.id]);
    
    const posts = results.map(p => ({
      id: p.id,
      title: p.title,
      text: p.content,
      author: p.author_name,
      date: formatDate(p.timestamp),
      category: p.category,
      image: p.image,
      views: p.views,
      likes: p.likes,
      commentsCount: p.comments_count,
      followers: formatFollowers(p.followers_count),
      isLiked: !!p.isLiked,
      isSaved: !!p.isSaved,
      isFollowing: !!p.isFollowing,
      comments: []
    }));
    
    res.json(posts);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch saved posts' });
  }
});

module.exports = router;