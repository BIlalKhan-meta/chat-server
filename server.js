const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.static(path.join(__dirname)));

// Serve the HTML file
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Store active users and their socket connections
const activeUsers = new Map(); // userId -> socketId
const userSockets = new Map(); // socketId -> userId
const userRooms = new Map(); // userId -> Set of roomIds they're in
const userData = new Map(); // userId -> {username, socketId}

// Helper function to create a private room ID for two users
function createPrivateRoomId(userId1, userId2) {
  const users = [userId1, userId2].sort();
  return `private_${users[0]}_${users[1]}`;
}

// Helper function to validate if a user can access a room
function canUserAccessRoom(userId, roomId) {
  if (!userRooms.has(userId)) return false;
  return userRooms.get(userId).has(roomId);
}

// Helper function to broadcast user list to all connected users
function broadcastUserList() {
  const users = Array.from(userData.entries()).map(([userId, userData]) => ({
    userId: userId,
    username: userData.username
  }));
  
  io.emit('userListUpdate', users);
}

// Add a simple test endpoint
app.get('/test', (req, res) => {
  res.json({ 
    message: 'Chat server is running!', 
    timestamp: new Date().toISOString(),
    status: 'OK'
  });
});

// Get active users endpoint
app.get('/users', (req, res) => {
  const users = Array.from(activeUsers.keys());
  res.json({ 
    activeUsers: users,
    count: users.length,
    timestamp: new Date().toISOString()
  });
});

// Create an HTTP server
const server = http.createServer(app);

// Create Socket.io server
const io = new Server(server, {
  cors: {
    origin: "*", // Allow all origins for development
    methods: ["GET", "POST"],
    credentials: true
  },
  allowEIO3: true // Allow older Engine.IO versions
});

io.on('connection', (socket) => {
  console.log('⚡ New user connected:', socket.id);
  console.log('📡 Connection from:', socket.handshake.address);
  console.log('🌐 Headers:', socket.handshake.headers);

  // Listen for user registration
  socket.on('registerUser', (data) => {
    const { userId, username } = data;
    if (userId && username) {
      activeUsers.set(userId, socket.id);
      userSockets.set(socket.id, userId);
      userRooms.set(userId, new Set());
      userData.set(userId, { username, socketId: socket.id });
      console.log(`👤 User registered: ${username} (${userId})`);
      socket.emit('userRegistered', { userId, username, socketId: socket.id });
      
      // Broadcast updated user list to all connected users
      broadcastUserList();
    }
  });

  // Listen for join-room event (for private chat between two users)
  socket.on('joinRoom', (data) => {
    const { userId, targetUserId } = data;
    
    if (!userId || !targetUserId) {
      socket.emit('error', { message: 'User ID and target user ID are required' });
      return;
    }

    // Verify both users exist
    if (!activeUsers.has(userId) || !activeUsers.has(targetUserId)) {
      socket.emit('error', { message: 'One or both users not found' });
      return;
    }

    // Create a unique room ID for the two users
    const privateRoomId = createPrivateRoomId(userId, targetUserId);
    
    // Join the room
    socket.join(privateRoomId);
    
    // Track the room for both users
    userRooms.get(userId).add(privateRoomId);
    userRooms.get(targetUserId).add(privateRoomId);
    
    console.log(`User ${userId} joined private room ${privateRoomId} with ${targetUserId}`);
    socket.emit('joinedRoom', { roomId: privateRoomId, userId, targetUserId });
  });

  // Listen for leave-room event
  socket.on('leaveRoom', (data) => {
    const { userId, targetUserId } = data;
    
    if (!userId || !targetUserId) {
      socket.emit('error', { message: 'User ID and target user ID are required' });
      return;
    }

    const privateRoomId = createPrivateRoomId(userId, targetUserId);
    
    // Leave the room
    socket.leave(privateRoomId);
    
    // Remove the room from user's tracked rooms
    if (userRooms.has(userId)) {
      userRooms.get(userId).delete(privateRoomId);
    }
    
    console.log(`User ${userId} left room ${privateRoomId}`);
    socket.emit('leftRoom', { roomId: privateRoomId, userId });
  });

  // Listen for message and send to private room
  socket.on('sendMessage', (data) => {
    const { message, sender, senderId, targetUserId, timestamp } = data;
    
    if (!senderId || !targetUserId) {
      socket.emit('error', { message: 'Sender ID and target user ID are required' });
      return;
    }

    // Verify sender exists
    if (!activeUsers.has(senderId)) {
      socket.emit('error', { message: 'Sender not found' });
      return;
    }

    // Create a unique room ID for the two users
    const privateRoomId = createPrivateRoomId(senderId, targetUserId);
    
    // Verify sender can access this room
    if (!canUserAccessRoom(senderId, privateRoomId)) {
      socket.emit('error', { message: 'You are not authorized to send messages to this user' });
      return;
    }
    
    console.log(`📩 Message from ${sender} (${senderId}) to ${targetUserId}: ${message}`);
    
    // Create a message object with timestamp and ID
    const messageData = {
      id: Date.now().toString(),
      chatId: privateRoomId,
      message: message,
      sender: sender,
      senderId: senderId,
      targetUserId: targetUserId,
      timestamp: timestamp || new Date().toISOString(),
      created_at: timestamp || new Date().toISOString()
    };
    
    // Send message only to the private room (both users)
    io.to(privateRoomId).emit('receiveMessage', messageData);
  });

  // Listen for typing events
  socket.on('typing', (data) => {
    const { userId, targetUserId, isTyping } = data;
    
    if (!userId || !targetUserId) {
      return;
    }

    // Create a unique room ID for the two users
    const privateRoomId = createPrivateRoomId(userId, targetUserId);
    
    // Verify user can access this room
    if (!canUserAccessRoom(userId, privateRoomId)) {
      return;
    }
    
    console.log(`⌨️ User ${userId} ${isTyping ? 'started' : 'stopped'} typing to ${targetUserId}`);
    
    // Broadcast typing status to the private room except the sender
    socket.to(privateRoomId).emit('typing', { chatId: privateRoomId, userId, isTyping });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    const userId = userSockets.get(socket.id);
    if (userId) {
      activeUsers.delete(userId);
      userSockets.delete(socket.id);
      userRooms.delete(userId);
      userData.delete(userId);
      console.log(`❌ User disconnected: ${userId} (${socket.id})`);
      
      // Broadcast updated user list to all connected users
      broadcastUserList();
    } else {
      console.log('❌ User disconnected:', socket.id);
    }
  });
});

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`🚀 Socket.IO Server running on port ${PORT}`);
  console.log(`🔒 Private messaging enabled - each user only sees their own conversations`);
});
