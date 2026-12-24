import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}
async function loadTs(path, prefix = "") {
  const content = (await source(path)).replace(/^import .*;\n/gm, "");
  const code = stripTypeScriptTypes(prefix + content);
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}
const validation = await loadTs("src/lib/validation.ts");
const calls = [];
let nextRows = [];
globalThis.authTest = {
  ...validation,
  hash: async password => { calls.push(["hash", password]); return "hash"; },
  compare: async password => { calls.push(["compare", password]); return true; },
  createSession: async id => { calls.push(["session", id]); },
  database: () => async (query, ...args) => {
    calls.push(["sql", query.join("?"), args]);
    return nextRows;
  }
};
const prefix = "const {jsonError,jsonObject,passwordValid,usernameValid,loginPasswordValid,hash,compare,createSession,database}=globalThis.authTest;\n";
const register = await loadTs("src/app/api/auth/register/route.ts", prefix);
const login = await loadTs("src/app/api/auth/login/route.ts", prefix);
const request = body => new Request("https://example.invalid", {
  method:"POST", headers:{"Content-Type":"application/json"}, body
});
const account = { username:"testuser", password:"testpass1234", ageConfirmed:true };
const reset = rows => { calls.length = 0; nextRows=rows; };

test("accepts passwords through exactly 72 UTF-8 bytes, rejects truncation", () => {
  assert.equal(validation.passwordValid("x".repeat(72)), true);
  assert.equal(validation.passwordValid("x".repeat(73)), false);
  assert.equal(validation.passwordValid("é".repeat(36)), true);
  assert.equal(validation.passwordValid("é".repeat(37)), false);
  assert.equal(validation.passwordValid("short"), false);
});
test("rejects malformed or non-object bodies before database activity", async () => {
  reset([]);
  for (const raw of ["{", "null", "[]", "true"]) {
    assert.equal((await register.POST(request(raw))).status,400);
    assert.equal((await login.POST(request(raw))).status,400);
  }
  assert.deepEqual(calls, []);
});
test("registration rejects overlong passwords before hashing", async () => {
  reset([]);
  assert.equal((await register.POST(request(JSON.stringify({...account,password:"z".repeat(73)})))).status,400);
  assert.deepEqual(calls, []);
});
test("atomic duplicate registration returns 409 and never starts a session", async () => {
  reset([]);
  const response = await register.POST(request(JSON.stringify(account)));
  assert.equal(response.status,409);
  assert.match(calls[1][1], /ON CONFLICT \(username\) DO NOTHING/);
  assert.ok(!calls.some(c=>c[0]==="session"));
});
test("successful registration starts session without exposing hash", async () => {
  reset([{ id:"test-id", username:"testuser", display_name:"Test" }]);
  const response = await register.POST(request(JSON.stringify(account)));
  assert.equal(response.status,201);
  assert.deepEqual(calls.at(-1), ["session","test-id"]);
  assert.equal((await response.json()).user.password_hash, undefined);
});
test("existing long-password accounts keep sign-in compatibility", async () => {
  reset([{ id:"test-id", username:"testuser", password_hash:"hash" }]);
  const legacy = "x".repeat(100);
  const response = await login.POST(request(JSON.stringify({...account,password:legacy})));
  assert.equal(response.status,200);
  assert.ok(calls.some(c=>c[0]==="compare"&&c[1]===legacy));
  assert.equal((await response.json()).user.password_hash,undefined);
});
test("login rejects invalid shapes, usernames and overlong input without database calls", async () => {
  reset([]);
  for (const body of [{...account,password:"x".repeat(201)},{...account,username:"invalid username"}]) {
    assert.equal((await login.POST(request(JSON.stringify(body)))).status,400);
  }
  assert.deepEqual(calls,[]);
});
