const io = require('socket.io-client');

// Test the user-specific chat functionality
console.log('🧪 Testing user-specific chat server...\n');

// Create two client connections to simulate two users
const user1 = io('http://localhost:3000');
const user2 = io('http://localhost:3000');

let user1Id = 'user1_' + Date.now();
let user2Id = 'user2_' + Date.now();

// User 1 setup
user1.on('connect', () => {
  console.log('✅ User 1 connected');
  
  // Register user 1
  user1.emit('registerUser', { 
    userId: user1Id, 
    username: 'Alice' 
  });
  
  // Join a private room with user 2
  user1.emit('joinRoom', { 
    userId: user1Id, 
    targetUserId: user2Id 
  });
});

// User 2 setup
user2.on('connect', () => {
  console.log('✅ User 2 connected');
  
  // Register user 2
  user2.emit('registerUser', { 
    userId: user2Id, 
    username: 'Bob' 
  });
  
  // Join the same private room
  user2.emit('joinRoom', { 
    userId: user2Id, 
    targetUserId: user1Id 
  });
});

// Listen for messages
user1.on('receiveMessage', (data) => {
  console.log('📨 User 1 received:', data.message, 'from', data.sender);
});

user2.on('receiveMessage', (data) => {
  console.log('📨 User 2 received:', data.message, 'from', data.sender);
});

// Test sending messages
setTimeout(() => {
  console.log('\n📤 User 1 sending message to User 2...');
  user1.emit('sendMessage', {
    message: 'Hello Bob! This is a private message.',
    sender: 'Alice',
    senderId: user1Id,
    targetUserId: user2Id
  });
}, 2000);

setTimeout(() => {
  console.log('📤 User 2 sending message to User 1...');
  user2.emit('sendMessage', {
    message: 'Hi Alice! This is also private.',
    sender: 'Bob',
    senderId: user2Id,
    targetUserId: user1Id
  });
}, 3000);

// Test with a third user to ensure isolation
setTimeout(() => {
  const user3 = io('http://localhost:3000');
  const user3Id = 'user3_' + Date.now();
  
  user3.on('connect', () => {
    console.log('\n✅ User 3 connected (should not see previous messages)');
    
    user3.emit('registerUser', { 
      userId: user3Id, 
      username: 'Charlie' 
    });
    
    // User 3 tries to join the same room
    user3.emit('joinRoom', { 
      userId: user3Id, 
      targetUserId: user1Id 
    });
    
    user3.on('receiveMessage', (data) => {
      console.log('📨 User 3 received:', data.message, 'from', data.sender);
    });
    
    // User 3 sends a message to User 1
    setTimeout(() => {
      console.log('📤 User 3 sending message to User 1...');
      user3.emit('sendMessage', {
        message: 'Hello Alice from Charlie!',
        sender: 'Charlie',
        senderId: user3Id,
        targetUserId: user1Id
      });
    }, 1000);
  });
}, 4000);

// Clean up after test
setTimeout(() => {
  console.log('\n🧹 Cleaning up test connections...');
  user1.disconnect();
  user2.disconnect();
  process.exit(0);
}, 8000);