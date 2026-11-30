import assert from 'node:assert/strict';

export const responseMock = () => {
  const response = {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  return response;
};

export const requestMock = ({ userId, params = {}, body = {}, query = {} } = {}) => ({
  user: userId ? { id: userId } : undefined,
  params,
  body,
  query,
});

export const expectStatus = (response, status) => assert.equal(response.statusCode, status);
