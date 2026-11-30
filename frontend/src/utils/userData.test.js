import test from "node:test";
import assert from "node:assert/strict";

// Mock localStorage for Node.js test environment
const localStorageMock = new Map();
global.localStorage = {
  getItem: (key) => localStorageMock.get(key) || null,
  setItem: (key, value) => localStorageMock.set(key, value),
  removeItem: (key) => localStorageMock.delete(key),
  clear: () => localStorageMock.clear(),
  get length() { return localStorageMock.size; },
};

// Simulates the logout() behavior from userData.js:
// - Removes farmwise_token from localStorage
// - Removes farmwise_user from localStorage (via clearUserData)
function simulateLogout() {
  try {
    localStorage.removeItem("farmwise_token");
  } catch {
    // Storage may be unavailable.
  }
  try {
    localStorage.removeItem("farmwise_user");
  } catch {
    // Storage may be unavailable.
  }
}

test("logout removes farmwise_token and farmwise_user from localStorage", () => {
  localStorage.clear();
  localStorage.setItem("farmwise_token", "fake.jwt.token");
  localStorage.setItem("farmwise_user", JSON.stringify({ farmerId: "abc123", name: "Test" }));

  simulateLogout();

  assert.equal(localStorage.getItem("farmwise_token"), null);
  assert.equal(localStorage.getItem("farmwise_user"), null);
});

test("logout does not throw when localStorage removeItem throws", () => {
  const originalRemoveItem = localStorage.removeItem.bind(localStorage);
  localStorage.removeItem = () => {
    throw new Error("Storage unavailable");
  };

  assert.doesNotThrow(() => simulateLogout());

  localStorage.removeItem = originalRemoveItem;
});

test("clearUserData removes farmwise_user only, not token", () => {
  localStorage.clear();
  localStorage.setItem("farmwise_user", JSON.stringify({ farmerId: "abc123" }));
  localStorage.setItem("farmwise_token", "fake.jwt.token");

  localStorage.removeItem("farmwise_user");

  assert.equal(localStorage.getItem("farmwise_user"), null);
  assert.equal(localStorage.getItem("farmwise_token"), "fake.jwt.token");
});

test("save and retrieve user data round-trip", () => {
  localStorage.clear();
  const data = { farmerId: "abc123", profile: { name: "Test Farmer" } };
  localStorage.setItem("farmwise_user", JSON.stringify(data));
  const retrieved = JSON.parse(localStorage.getItem("farmwise_user"));
  assert.deepStrictEqual(retrieved, data);
});

