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

// GET user profile by username
router.get('/:username/profile', optionalAuth, async (req, res) => {
  try {
    const { username } = req.params;
    const userId = req.user ? req.user.id : 0;
    
    const query = `
      SELECT 
        u.id, u.username, u.created_at, u.name, u.bio, u.avatar,
        (SELECT COUNT(*) FROM posts WHERE author = u.id) AS post_count,
        (SELECT COUNT(*) FROM followers WHERE following_id = u.id) AS follower_count,
        (SELECT COUNT(*) FROM followers WHERE follower_id = u.id) AS following_count,
        EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
      FROM users u
      WHERE u.username = ?
    `;
    
    const [results] = await db.query(query, [userId, username]);
    
    if (results.length === 0) {
      console.warn(`User not found: ${username}`);
      return res.status(404).json({ error: 'User not found' });
    }
    
    const user = results[0];
    res.json({
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      bio: user.bio || '',
      avatar: user.avatar || '/default-avatar.png',
      posts: user.post_count,
      followers: user.follower_count,
      following: user.following_count,
      isFollowing: !!user.isFollowing,
      joined: formatDate(user.created_at)
    });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch user profile' });
  }
});

// GET user's posts by username
router.get('/:username/posts', optionalAuth, async (req, res) => {
  try {
    const { username } = req.params;
    const userId = req.user ? req.user.id : 0;
    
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
      WHERE u.username = ?
      ORDER BY p.timestamp DESC
    `;
    
    const [results] = await db.query(query, [userId, userId, userId, username]);
    
    const posts = results.map(p => ({
      id: p.id,
      title: p.title,
      text: p.content,
      author: p.author_name,
      authorId: p.author,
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

// Follow a user
router.post('/:userId/follow', authenticateToken, async (req, res) => {
  try {
    const targetUserId = req.params.userId;
    const followerId = req.user.id;

    // Can't follow yourself
    if (targetUserId == followerId) {
      return res.status(400).json({ error: 'Cannot follow yourself' });
    }

    // Check if target user exists
    const [userResults] = await db.query('SELECT id FROM users WHERE id = ?', [targetUserId]);
    
    if (userResults.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Check if already following
    const [followResults] = await db.query(
      'SELECT id FROM followers WHERE follower_id = ? AND following_id = ?', 
      [followerId, targetUserId]
    );

    if (followResults.length > 0) {
      return res.status(400).json({ error: 'Already following this user' });
    }

    // Create follow relationship
    const [insertResults] = await db.query(
      'INSERT INTO followers (follower_id, following_id) VALUES (?, ?)', 
      [followerId, targetUserId]
    );

    res.json({ 
      message: 'Successfully followed user', 
      followId: insertResults.insertId,
      following: true
    });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to follow user' });
  }
});

// Unfollow a user
router.delete('/:userId/follow', authenticateToken, async (req, res) => {
  try {
    const targetUserId = req.params.userId;
    const followerId = req.user.id;

    const [results] = await db.query(
      'DELETE FROM followers WHERE follower_id = ? AND following_id = ?', 
      [followerId, targetUserId]
    );

    if (results.affectedRows === 0) {
      return res.status(404).json({ error: 'Not following this user' });
    }

    res.json({ 
      message: 'Successfully unfollowed user',
      following: false
    });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to unfollow user' });
  }
});

// Get user's followers
router.get('/:userId/followers', optionalAuth, async (req, res) => {
  try {
    const userId = req.params.userId;
    const currentUserId = req.user ? req.user.id : 0;

    const query = `
      SELECT 
        u.id, u.username, u.name, u.avatar, u.bio,
        EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
      FROM followers f
      JOIN users u ON f.follower_id = u.id
      WHERE f.following_id = ?
      ORDER BY f.created_at DESC
    `;

    const [results] = await db.query(query, [currentUserId, userId]);

    const followers = results.map(user => ({
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      avatar: user.avatar || '/default-avatar.png',
      bio: user.bio || '',
      isFollowing: !!user.isFollowing
    }));

    res.json(followers);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch followers' });
  }
});

// Get who user is following
router.get('/:userId/following', optionalAuth, async (req, res) => {
  try {
    const userId = req.params.userId;
    const currentUserId = req.user ? req.user.id : 0;

    const query = `
      SELECT 
        u.id, u.username, u.name, u.avatar, u.bio,
        EXISTS(SELECT 1 FROM followers WHERE follower_id = ? AND following_id = u.id) AS isFollowing
      FROM followers f
      JOIN users u ON f.following_id = u.id
      WHERE f.follower_id = ?
      ORDER BY f.created_at DESC
    `;

    const [results] = await db.query(query, [currentUserId, userId]);

    const following = results.map(user => ({
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      avatar: user.avatar || '/default-avatar.png',
      bio: user.bio || '',
      isFollowing: !!user.isFollowing
    }));

    res.json(following);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch following' });
  }
});

// Get user by ID (utility endpoint)
router.get('/id/:userId', optionalAuth, async (req, res) => {
  try {
    const userId = req.params.userId;
    
    const query = `
      SELECT id, username, name, avatar, bio, created_at
      FROM users 
      WHERE id = ?
    `;
    
    const [results] = await db.query(query, [userId]);
    
    if (results.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    const user = results[0];
    res.json({
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      avatar: user.avatar || '/default-avatar.png',
      bio: user.bio || '',
      joined: formatDate(user.created_at)
    });
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// Update user profile
router.put('/:userId/profile', authenticateToken, async (req, res) => {
  try {
    const userId = req.params.userId;
    const { name, bio, avatar } = req.body;

    // Check if user is updating their own profile
    if (parseInt(userId) !== parseInt(req.user.id)) {
      return res.status(403).json({ error: 'Can only update your own profile' });
    }

    const query = `
      UPDATE users 
      SET name = ?, bio = ?, avatar = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `;
    
    const [results] = await db.query(query, [name, bio, avatar, userId]);
    
    if (results.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    // Get the updated user
    const getQuery = 'SELECT id, username, name, bio, avatar FROM users WHERE id = ?';
    const [userResults] = await db.query(getQuery, [userId]);
    
    if (userResults.length === 0) {
      return res.status(404).json({ error: 'User not found after update' });
    }
    
    res.json(userResults[0]);
  } catch (error) {
    console.error("Database error:", error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});
// Simple test endpoint
router.get('/test', (req, res) => {
  res.json({ message: 'User routes are working!' });
});

module.exports = router;