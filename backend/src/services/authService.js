import jwt from 'jsonwebtoken';

const getSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
  return process.env.JWT_SECRET;
};

export const generateToken = (id) => jwt.sign({ id }, getSecret(), { expiresIn: '1h' });
export const verifyToken = (token) => jwt.verify(token, getSecret());
