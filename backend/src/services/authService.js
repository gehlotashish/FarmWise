import jwt from 'jsonwebtoken';

const DEFAULT_JWT_EXPIRES_IN = '30d';

const getSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  return process.env.JWT_SECRET;
};

const getJwtExpiresIn = () => process.env.JWT_EXPIRES_IN?.trim() || DEFAULT_JWT_EXPIRES_IN;

export const generateToken = (id) => jwt.sign({ id }, getSecret(), { expiresIn: getJwtExpiresIn() });
export const verifyToken = (token) => jwt.verify(token, getSecret());
