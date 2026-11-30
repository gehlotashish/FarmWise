import { verifyToken } from '../services/authService.js';

const protect = (req, res, next) => {
  const header = req.get('authorization');
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ success: false, message: 'Authentication required' });
  try {
    const payload = verifyToken(header.slice(7).trim());
    if (!payload?.id) return res.status(401).json({ success: false, message: 'Invalid token' });
    req.user = { id: payload.id };
    return next();
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

// Support both default and named import patterns
export default protect;
export { protect };
