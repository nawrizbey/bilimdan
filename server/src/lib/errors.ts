export class AppError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function badRequest(message: string, code = 'BAD_REQUEST') {
  return new AppError(400, code, message);
}

export function unauthorized(message = 'Tizimga kirish talab qilinadi', code = 'UNAUTHORIZED') {
  return new AppError(401, code, message);
}

export function notFound(message = 'Topilmadi', code = 'NOT_FOUND') {
  return new AppError(404, code, message);
}

export function forbidden(message = 'Ruxsat berilmegen', code = 'FORBIDDEN') {
  return new AppError(403, code, message);
}

export function conflict(message: string, code = 'CONFLICT') {
  return new AppError(409, code, message);
}
