const http = require("http");
const fs = require("fs");
const path = require("path");

const MAX_GROUP_SIZE = 50;
let groups = []; // each group = { users: [], messages: [] }
let userGroupMap = {}; // username -> group index
let cooldowns = {}; // message cooldown

function assignGroup(username, forceNew = false) {
  // If already in a group and not forcing new
  if (!forceNew && userGroupMap[username] !== undefined) {
    return userGroupMap[username];
  }

  // If forcing new, remove from old group
  if (forceNew && userGroupMap[username] !== undefined) {
    let oldIndex = userGroupMap[username];
    groups[oldIndex].users = groups[oldIndex].users.filter(u => u !== username);
    delete userGroupMap[username];
  }

  // Find group with space (< 50 people)
  for (let i = 0; i < groups.length; i++) {
    if (groups[i].users.length < MAX_GROUP_SIZE) {
      groups[i].users.push(username);
      userGroupMap[username] = i;
      return i;
    }
  }

  // Otherwise create new group
  groups.push({ users: [username], messages: [] });
  let newIndex = groups.length - 1;
  userGroupMap[username] = newIndex;
  return newIndex;
}

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    fs.readFile(path.join(__dirname, "public", "index.html"), (err, data) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(data);
    });
  }

  // Change group
  else if (req.url.startsWith("/change-group") && req.method === "POST") {
    let body = "";
    req.on("data", chunk => { body += chunk.toString(); });
    req.on("end", () => {
      const data = JSON.parse(body);
      const username = data.username.trim();
      if (!username) {
        res.writeHead(400);
        return res.end("Missing username");
      }

      let newGroupIndex = assignGroup(username, true);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: true, newGroup: newGroupIndex }));
    });
  }

  // Get messages
  else if (req.url.startsWith("/chat") && req.method === "GET") {
    let params = new URL(req.url, "http://localhost:3000").searchParams;
    let username = params.get("username");
    if (!username) {
      res.writeHead(400);
      return res.end("Missing username");
    }

    let groupIndex = assignGroup(username);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(groups[groupIndex].messages));
  }

  // Send message
  else if (req.url === "/chat" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => { body += chunk.toString(); });
    req.on("end", () => {
      const data = JSON.parse(body);
      const username = data.username.trim();
      const text = data.text.trim();

      if (!username || !text) {
        res.writeHead(400);
        return res.end("Invalid message");
      }

      let groupIndex = assignGroup(username);
      const now = Date.now();

      // 10s cooldown per user
      if (cooldowns[username] && now - cooldowns[username] < 10000) {
        res.writeHead(429);
        return res.end("Wait 10 seconds before sending again.");
      }

      // Save message (no limit)
      groups[groupIndex].messages.push({ user: username, msg: text });

      cooldowns[username] = now;
      res.writeHead(200);
      res.end("OK");
    });
  }

  else {
    res.writeHead(404);
    res.end("Not found");
  }
});

server.listen(3000, () => console.log("✅ Chat server running at http://localhost:3000"));
