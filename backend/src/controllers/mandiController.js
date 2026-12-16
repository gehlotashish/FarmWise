import {
  fetchMandiPrices,
  getAvailableMandiStates,
  getAvailableMandiCommodities,
  clearMandiCache,
  getCacheStatus,
} from '../services/mandiService.js';

const resolveMandiErrorStatus = (error) => {
  const msg = (error?.message || '').toLowerCase();
  if (msg.includes('not configured')) return 503;
  // Upstream mandi API authentication failures are gateway issues, not user session 401s
  if (msg.includes('timed out') || msg.includes('request failed') || msg.includes('authentication')) return 502;
  if (msg.includes('rate limit')) return 429;
  return 500;
};

export const getMandiPrices = async (req, res) => {
  try {
    const filters = {};
    if (req.query.state) filters.state = req.query.state;
    if (req.query.district) filters.district = req.query.district;
    if (req.query.market) filters.market = req.query.market;
    if (req.query.commodity) filters.commodity = req.query.commodity;

    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit) || 100));

    const result = await fetchMandiPrices(filters, page, limit);

    res.json({
      success: true,
      data: result.records,
      meta: {
        total: result.total,
        count: result.count,
        source: result.source,
        updatedDate: result.updatedDate,
        stale: Boolean(result.stale),
        filters,
        pagination: { page, limit, total: result.total, totalPages: Math.ceil(result.total / limit) },
      },
    });
  } catch (error) {
    res.status(resolveMandiErrorStatus(error)).json({
      success: false,
      message: error.message,
    });
  }
};

export const getMandiStates = async (req, res) => {
  try {
    const states = await getAvailableMandiStates();
    res.json({
      success: true,
      data: states,
    });
  } catch (error) {
    res.status(resolveMandiErrorStatus(error)).json({
      success: false,
      message: error.message,
    });
  }
};

export const getMandiCommodities = async (req, res) => {
  try {
    const commodities = await getAvailableMandiCommodities(req.query.state || '');
    res.json({
      success: true,
      data: commodities,
    });
  } catch (error) {
    res.status(resolveMandiErrorStatus(error)).json({
      success: false,
      message: error.message,
    });
  }
};

export const refreshMandiCache = async (req, res) => {
  await clearMandiCache();
  res.json({
    success: true,
    message: 'Mandi cache cleared',
  });
};

export const getMandiCacheStatus = async (req, res) => {
  const status = await getCacheStatus();
  res.json({
    success: true,
    data: status,
  });
};
