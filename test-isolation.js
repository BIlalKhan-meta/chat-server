const io = require('socket.io-client');

console.log('🧪 Testing user isolation in chat server...\n');

// Test scenario: 3 users, each should only see messages from their specific conversations
const user1 = io('http://localhost:3000');
const user2 = io('http://localhost:3000');
const user3 = io('http://localhost:3000');

const user1Id = 'alice_' + Date.now();
const user2Id = 'bob_' + Date.now();
const user3Id = 'charlie_' + Date.now();

let user1Messages = [];
let user2Messages = [];
let user3Messages = [];

// User 1 (Alice) setup
user1.on('connect', () => {
  console.log('✅ Alice connected');
  user1.emit('registerUser', { userId: user1Id, username: 'Alice' });
});

user1.on('userRegistered', () => {
  console.log('👤 Alice registered');
  // Alice joins room with Bob
  user1.emit('joinRoom', { userId: user1Id, targetUserId: user2Id });
});

user1.on('joinedRoom', (data) => {
  console.log(`🏠 Alice joined room: ${data.roomId}`);
});

user1.on('receiveMessage', (data) => {
  user1Messages.push(data);
  console.log(`📨 Alice received: "${data.message}" from ${data.sender}`);
});

// User 2 (Bob) setup
user2.on('connect', () => {
  console.log('✅ Bob connected');
  user2.emit('registerUser', { userId: user2Id, username: 'Bob' });
});

user2.on('userRegistered', () => {
  console.log('👤 Bob registered');
  // Bob joins room with Alice
  user2.emit('joinRoom', { userId: user2Id, targetUserId: user1Id });
  // Bob also joins room with Charlie
  user2.emit('joinRoom', { userId: user2Id, targetUserId: user3Id });
});

user2.on('joinedRoom', (data) => {
  console.log(`🏠 Bob joined room: ${data.roomId}`);
});

user2.on('receiveMessage', (data) => {
  user2Messages.push(data);
  console.log(`📨 Bob received: "${data.message}" from ${data.sender}`);
});

// User 3 (Charlie) setup
user3.on('connect', () => {
  console.log('✅ Charlie connected');
  user3.emit('registerUser', { userId: user3Id, username: 'Charlie' });
});

user3.on('userRegistered', () => {
  console.log('👤 Charlie registered');
  // Charlie joins room with Bob
  user3.emit('joinRoom', { userId: user3Id, targetUserId: user2Id });
});

user3.on('joinedRoom', (data) => {
  console.log(`🏠 Charlie joined room: ${data.roomId}`);
});

user3.on('receiveMessage', (data) => {
  user3Messages.push(data);
  console.log(`📨 Charlie received: "${data.message}" from ${data.sender}`);
});

// Test sequence
setTimeout(() => {
  console.log('\n📤 TEST 1: Alice sends message to Bob');
  user1.emit('sendMessage', {
    message: 'Hello Bob! This is private between us.',
    sender: 'Alice',
    senderId: user1Id,
    targetUserId: user2Id
  });
}, 2000);

setTimeout(() => {
  console.log('\n📤 TEST 2: Bob sends message to Alice');
  user2.emit('sendMessage', {
    message: 'Hi Alice! This is also private.',
    sender: 'Bob',
    senderId: user2Id,
    targetUserId: user1Id
  });
}, 3000);

setTimeout(() => {
  console.log('\n📤 TEST 3: Bob sends message to Charlie');
  user2.emit('sendMessage', {
    message: 'Hello Charlie! This is between Bob and Charlie.',
    sender: 'Bob',
    senderId: user2Id,
    targetUserId: user3Id
  });
}, 4000);

setTimeout(() => {
  console.log('\n📤 TEST 4: Charlie sends message to Bob');
  user3.emit('sendMessage', {
    message: 'Hi Bob! Charlie here.',
    sender: 'Charlie',
    senderId: user3Id,
    targetUserId: user2Id
  });
}, 5000);

setTimeout(() => {
  console.log('\n📤 TEST 5: Alice tries to send message to Charlie (should fail - no room)');
  user1.emit('sendMessage', {
    message: 'This should not reach Charlie!',
    sender: 'Alice',
    senderId: user1Id,
    targetUserId: user3Id
  });
}, 6000);

// Results analysis
setTimeout(() => {
  console.log('\n📊 RESULTS ANALYSIS:');
  console.log('==================');
  
  console.log(`\nAlice received ${user1Messages.length} messages:`);
  user1Messages.forEach((msg, i) => {
    console.log(`  ${i+1}. "${msg.message}" from ${msg.sender}`);
  });
  
  console.log(`\nBob received ${user2Messages.length} messages:`);
  user2Messages.forEach((msg, i) => {
    console.log(`  ${i+1}. "${msg.message}" from ${msg.sender}`);
  });
  
  console.log(`\nCharlie received ${user3Messages.length} messages:`);
  user3Messages.forEach((msg, i) => {
    console.log(`  ${i+1}. "${msg.message}" from ${msg.sender}`);
  });
  
  // Verify isolation
  console.log('\n🔍 ISOLATION VERIFICATION:');
  console.log('==========================');
  
  const aliceBobMessages = user1Messages.filter(msg => 
    (msg.senderId === user2Id || msg.senderId === user1Id) && 
    (msg.targetUserId === user1Id || msg.targetUserId === user2Id)
  );
  
  const bobCharlieMessages = user2Messages.filter(msg => 
    (msg.senderId === user3Id || msg.senderId === user2Id) && 
    (msg.targetUserId === user2Id || msg.targetUserId === user3Id)
  );
  
  const charlieBobMessages = user3Messages.filter(msg => 
    (msg.senderId === user2Id || msg.senderId === user3Id) && 
    (msg.targetUserId === user3Id || msg.targetUserId === user2Id)
  );
  
  console.log(`✅ Alice-Bob conversation: ${aliceBobMessages.length} messages (expected: 2)`);
  console.log(`✅ Bob-Charlie conversation: ${bobCharlieMessages.length} messages (expected: 2)`);
  console.log(`✅ Charlie-Bob conversation: ${charlieBobMessages.length} messages (expected: 2)`);
  
  // Check for cross-contamination
  const aliceSeesCharlie = user1Messages.some(msg => msg.senderId === user3Id);
  const charlieSeesAlice = user3Messages.some(msg => msg.senderId === user1Id);
  
  console.log(`❌ Alice sees Charlie messages: ${aliceSeesCharlie} (expected: false)`);
  console.log(`❌ Charlie sees Alice messages: ${charlieSeesAlice} (expected: false)`);
  
  if (!aliceSeesCharlie && !charlieSeesAlice && aliceBobMessages.length === 2 && bobCharlieMessages.length === 2) {
    console.log('\n🎉 SUCCESS: User isolation is working correctly!');
  } else {
    console.log('\n❌ FAILURE: User isolation is not working properly!');
  }
  
  // Clean up
  user1.disconnect();
  user2.disconnect();
  user3.disconnect();
  process.exit(0);
}, 8000);