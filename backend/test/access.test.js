// Needs MONGODB_URI (an empty database), JWT_SECRET and PORT.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { io } = require('socket.io-client');

const url = `http://127.0.0.1:${process.env.PORT}`;
const tokens = {};
let User;
let Case;

before(async () => {
  assert.match(process.env.MONGODB_URI || '', /_ci$/, 'use a database whose name ends in _ci');
  require('../server');
  User = require('../models/User');
  Case = require('../models/Case');
  await mongoose.connection.asPromise();
  await mongoose.connection.dropDatabase();
  for (const [name, role] of [['asha', 'user'], ['ravi', 'user'], ['boss', 'admin']]) {
    const user = await User.create({ name, email: `${name}@example.com`, password: 'test-password', role });
    tokens[name] = { id: user._id, jwt: jwt.sign({ id: user._id, role }, process.env.JWT_SECRET) };
  }
});

after(() => {
  setTimeout(() => process.exit(), 100);
});

const get = (path, who) => fetch(url + path, { headers: { Authorization: `Bearer ${tokens[who].jwt}` } });

test('people can open their own case but not each other\'s', async () => {
  const item = await Case.create({
    animalType: 'dog', description: 'Hurt leg', location: { lat: 17, lng: 82 }, createdBy: tokens.asha.id
  });
  assert.equal((await get(`/api/cases/${item._id}`, 'asha')).status, 200);
  assert.equal((await get(`/api/cases/${item._id}`, 'ravi')).status, 403);
  assert.equal((await get(`/api/cases/${item._id}`, 'boss')).status, 200);
});

test('only admins receive the live feed', async () => {
  const received = [];
  const join = (name, token) => new Promise((resolve) => {
    const socket = io(url, { auth: { token }, transports: ['websocket'] });
    socket.on('new-case', () => received.push(name));
    socket.on('connect', () => { socket.emit('join-admin-room'); resolve(socket); });
  });
  const sockets = await Promise.all([
    join('nobody', undefined), join('asha', tokens.asha.jwt), join('boss', tokens.boss.jwt)
  ]);
  await new Promise((r) => setTimeout(r, 500));

  const form = new FormData();
  form.set('animalType', 'cat');
  form.set('description', 'Stuck in a tree');
  form.set('location', JSON.stringify({ lat: 17, lng: 82 }));
  const res = await fetch(`${url}/api/cases`, {
    method: 'POST', body: form, headers: { Authorization: `Bearer ${tokens.asha.jwt}` }
  });
  assert.equal(res.status, 201);
  await new Promise((r) => setTimeout(r, 500));
  sockets.forEach((s) => s.close());
  assert.deepEqual(received, ['boss']);
});

test('the photo check needs a sign-in', async () => {
  const send = (headers) => {
    const body = new FormData();
    body.append('image', new Blob(['x'], { type: 'image/png' }), 'dog.png');
    return fetch(`${url}/api/vision-check`, { method: 'POST', headers, body });
  };
  assert.equal((await send({})).status, 401);
  assert.equal((await send({ Authorization: `Bearer ${tokens.asha.jwt}` })).status, 200);
});
