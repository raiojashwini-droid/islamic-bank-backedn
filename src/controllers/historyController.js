import {
  getHistoryById,
  listHistory,
  markAllHistoryNotificationsRead,
} from '../services/historyService.js';
import { ApiError } from '../utils/apiError.js';

export async function listHistoryController(req, res, next) {
  try {
    const data = await listHistory({
      search: String(req.query.search || '').trim(),
      status: String(req.query.status || 'All').trim(),
      actionType: String(req.query.actionType || '').trim(),
      dateFrom: String(req.query.dateFrom || '').trim(),
      dateTo: String(req.query.dateTo || '').trim(),
      page: Math.max(1, parseInt(req.query.page, 10) || 1),
      limit: Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10)),
    });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

export async function getHistoryByIdController(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) throw new ApiError(400, 'Invalid history ID.');
    const record = await getHistoryById(id);
    return res.json({ history: record });
  } catch (err) {
    return next(err);
  }
}

export async function markHistoryReadController(_req, res, next) {
  try {
    const result = await markAllHistoryNotificationsRead();
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
