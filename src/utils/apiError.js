export class ApiError extends Error {
  constructor(statusCode, message, fieldErrors = null) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.fieldErrors = fieldErrors;
  }
}
