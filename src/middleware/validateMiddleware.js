import { ApiError } from '../utils/apiError.js';

export function validateRequest({ body, query, params }) {
  return (req, _res, next) => {
    try {
      if (params) {
        req.params = params.parse(req.params);
      }
      if (query) {
        req.query = query.parse(req.query);
      }
      if (body) {
        req.body = body.parse(req.body);
      }
      return next();
    } catch (err) {
      if (err && err.issues) {
        const fieldErrors = {};
        for (const issue of err.issues) {
          const key = issue.path?.join('.') || 'form';
          if (!fieldErrors[key]) {
            fieldErrors[key] = issue.message;
          }
        }
        return next(new ApiError(400, 'Request validation failed.', fieldErrors));
      }
      return next(err);
    }
  };
}
